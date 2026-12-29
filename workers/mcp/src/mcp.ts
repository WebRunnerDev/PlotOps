import type { ToolContext } from "./tool-io.ts";

import {
    errorResponse,
    INVALID_PARAMS,
    INVALID_REQUEST,
    type JsonRpcId,
    type JsonRpcRequest,
    METHOD_NOT_FOUND,
    PARSE_ERROR,
    parseJsonRpcBody,
    success,
} from "./jsonrpc.ts";
import {
    MAX_MCP_BODY_BYTES,
    TASK_COMMENT_PAGE_SIZE,
    utf8ByteLength,
} from "./limits.ts";
import { RICH_TEXT_FORMAT_HINT } from "./rich-text.ts";
import { ToolInputError } from "./tool-io.ts";
import { callTool, toolListPayload } from "./tools/registry.ts";

const PROTOCOL_VERSION = "2025-06-18";
const SUPPORTED_PROTOCOLS = new Set(["2024-11-05", "2025-03-26", "2025-06-18"]);

export const SERVER_INSTRUCTIONS = [
    "PlotOps project tracker. Use list_projects, then list_boards and list_tasks. Status is a board column id (see list_boards). Task keys repeat across Projects: pass get_task project_id with task_key when you know the Project. You act as the signed-in user; RLS applies.",
    "How PlotOps works and where a page or setting is (Roles, Boards, Sprints, GitHub, what MCP cannot do): read get_guide before telling the user how to do something in PlotOps.",
    "To assign work, find people with list_members and pass their user_id as assignee_id.",
    "Model structure with fields, never with text in the description: epic_id (list_epics), parent_id for Parent Task / Subtask, and link_tasks for blocks / relates_to. get_task returns these relations.",
    "Look up ids before passing them: label_ids from list_labels, sprint_id from list_sprints, Custom fields from list_custom_fields (write with set_custom_field). Tasks are never deleted: archive_task hides one, restore_task brings it back.",
    'Sprint or Backlog: when the user asks for work now or "in this Sprint", pass create_task sprint_id "active". For ideas, later work, or when it is unclear, omit sprint_id, then tell the user where the Task landed (the result\'s task.sprint; null = Backlog) and that it can be moved to the Active Sprint.',
    `Task descriptions and comments: ${RICH_TEXT_FORMAT_HINT}`,
    `Reading a Task: get_task returns its description and its newest ${TASK_COMMENT_PAGE_SIZE} comments (newest first) as that HTML; read older comments with list_comments from comments_page.next_offset. Long text (description, comment, Custom field value) is clipped with a marker (description_clipped / body_clipped / value_clipped, next_offset): read the rest with get_task_text. Its images list shows every picture of the description and the comments shown: get_task_image shows one with source plotops; open an external one's src with your own web tools.`,
    'Git: when you write code for a PlotOps task, put its task_key (e.g. WEB-12) in the branch name, every commit message and the PR title — e.g. branch feat/WEB-12-login-form, commit "feat: add login form (WEB-12)", PR "WEB-12: Login form". PlotOps links branches, commits and PRs to the task by that key, with no manual step. Keep the repo\'s own naming conventions; only the key is required. get_task, create_task and change_status return ready-made names in `git`.',
].join("\n");

export function acceptsMcp(request: Request): boolean {
    const accept = request.headers.get("Accept") ?? "";
    if (!accept) return true;
    return (
        accept.includes("application/json") ||
        accept.includes("text/event-stream") ||
        accept.includes("*/*")
    );
}

export async function handleMcpPost(
    body: string,
    context: ToolContext
): Promise<Response> {
    if (utf8ByteLength(body) > MAX_MCP_BODY_BYTES) {
        return Response.json(
            { error: "payload_too_large" },
            {
                headers: { "Content-Type": "application/json" },
                status: 413,
            }
        );
    }

    let parsed: JsonRpcRequest | JsonRpcRequest[];
    try {
        parsed = parseJsonRpcBody(body);
    } catch (error) {
        const isParse = error instanceof SyntaxError;
        return Response.json(
            errorResponse(
                null,
                isParse ? PARSE_ERROR : INVALID_REQUEST,
                isParse ? "Parse error" : "Invalid request"
            )
        );
    }

    const batch = Array.isArray(parsed) ? parsed : [parsed];
    const responses = [];
    for (const item of batch) {
        const response = await handleRequest(item, context);
        if (response) responses.push(response);
    }

    if (responses.length === 0) {
        return new Response(null, { status: 202 });
    }

    const payload = Array.isArray(parsed) ? responses : responses[0];
    return Response.json(payload);
}

async function handleRequest(request: JsonRpcRequest, context: ToolContext) {
    const id: JsonRpcId = request.id ?? null;
    const isNotification = request.id === undefined;

    try {
        switch (request.method) {
            case "initialize": {
                const parameters = recordParameters(request.params);
                return success(id, {
                    capabilities: { tools: { listChanged: false } },
                    instructions: SERVER_INSTRUCTIONS,
                    protocolVersion: protocolVersion(
                        parameters.protocolVersion
                    ),
                    serverInfo: { name: "plotops", version: "1.0.0" },
                });
            }
            case "notifications/cancelled":
            case "notifications/initialized":
            case "ping": {
                if (isNotification || request.method !== "ping") {
                    return null;
                }
                return success(id, {});
            }
            case "tools/call": {
                const parameters = recordParameters(request.params);
                const name = parameters.name;
                if (typeof name !== "string" || name.length === 0) {
                    return errorResponse(
                        id,
                        INVALID_PARAMS,
                        "tools/call requires name"
                    );
                }
                const result = await callTool(
                    name,
                    parameters.arguments,
                    context
                );
                return success(id, {
                    content: [
                        { text: result.text, type: "text" },
                        ...(result.images ?? []).map((image) => ({
                            data: image.data,
                            mimeType: image.mimeType,
                            type: "image",
                        })),
                    ],
                    isError: result.isError === true,
                });
            }
            case "tools/list": {
                return success(id, toolListPayload());
            }
            default: {
                return errorResponse(
                    id,
                    METHOD_NOT_FOUND,
                    `Method not found: ${request.method}`
                );
            }
        }
    } catch (error) {
        if (error instanceof ToolInputError) {
            return errorResponse(id, INVALID_PARAMS, error.message);
        }
        const message =
            error instanceof Error ? error.message : "Internal error";
        // Workers Logs ([observability] in wrangler.toml). A database error
        // such as a column a migration dropped lands here; the client only
        // sees isError. Arguments are left out: they carry user content.
        console.error({
            event: "mcp_tool_error",
            message,
            method: request.method,
            tool: toolNameOf(request),
        });
        return success(id, {
            content: [{ text: message, type: "text" }],
            isError: true,
        });
    }
}

function protocolVersion(requested: unknown): string {
    if (typeof requested === "string" && SUPPORTED_PROTOCOLS.has(requested)) {
        return requested;
    }
    return PROTOCOL_VERSION;
}

function recordParameters(parameters: unknown): Record<string, unknown> {
    if (
        !parameters ||
        typeof parameters !== "object" ||
        Array.isArray(parameters)
    ) {
        return {};
    }
    return parameters as Record<string, unknown>;
}

function toolNameOf(request: JsonRpcRequest): null | string {
    if (request.method !== "tools/call") return null;
    const name = recordParameters(request.params).name;
    return typeof name === "string" ? name : null;
}
