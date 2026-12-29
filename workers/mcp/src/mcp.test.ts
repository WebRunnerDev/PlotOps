import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { handleMcpPost } from "./mcp.ts";
import { TOOLS } from "./tools/registry.ts";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function fakeContext() {
    return {
        clientId: "client",
        supabase: {} as never,
        user: { id: "user-1" } as never,
    };
}

describe("MCP Streamable HTTP handler", () => {
    it("answers initialize and tools/list without a session", async () => {
        const init = await handleMcpPost(
            JSON.stringify({
                id: 1,
                jsonrpc: "2.0",
                method: "initialize",
                params: { protocolVersion: "2025-06-18" },
            }),
            fakeContext()
        );
        const initBody = (await init.json()) as {
            result: { protocolVersion: string; serverInfo: { name: string } };
        };
        expect(initBody.result.protocolVersion).toBe("2025-06-18");
        expect(initBody.result.serverInfo.name).toBe("plotops");

        const list = await handleMcpPost(
            JSON.stringify({
                id: 2,
                jsonrpc: "2.0",
                method: "tools/list",
            }),
            fakeContext()
        );
        const listBody = (await list.json()) as {
            result: { tools: Array<{ name: string }> };
        };
        expect(listBody.result.tools.map((tool) => tool.name)).toEqual(
            TOOLS.map((tool) => tool.name)
        );
    });

    it("returns 202 for notifications with no id", async () => {
        const response = await handleMcpPost(
            JSON.stringify({
                jsonrpc: "2.0",
                method: "notifications/initialized",
            }),
            fakeContext()
        );
        expect(response.status).toBe(202);
    });

    it("logs a failing tool call without its arguments", async () => {
        const failing = {
            from: () => ({
                select: () => ({
                    order: () => ({
                        limit: async () => ({
                            data: null,
                            error: {
                                message: "column tasks.repo does not exist",
                            },
                        }),
                    }),
                }),
            }),
        };
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            const response = await handleMcpPost(
                JSON.stringify({
                    id: 3,
                    jsonrpc: "2.0",
                    method: "tools/call",
                    params: {
                        arguments: { limit: 7 },
                        name: "list_projects",
                    },
                }),
                { ...fakeContext(), supabase: failing as never }
            );
            const body = (await response.json()) as {
                result: { isError: boolean };
            };
            expect(body.result.isError).toBe(true);
            expect(logged).toHaveBeenCalledWith({
                event: "mcp_tool_error",
                message: "column tasks.repo does not exist",
                method: "tools/call",
                tool: "list_projects",
            });
        } finally {
            logged.mockRestore();
        }
    });

    it("answers a tool call with a field the tool does not take as invalid params, naming the field", async () => {
        const response = await handleMcpPost(
            JSON.stringify({
                id: 4,
                jsonrpc: "2.0",
                method: "tools/call",
                params: { arguments: { team_id: "t" }, name: "whoami" },
            }),
            fakeContext()
        );

        expect(await response.json()).toEqual({
            error: {
                code: -32_602,
                message: "whoami takes no fields, not team_id",
            },
            id: 4,
            jsonrpc: "2.0",
        });
    });

    it("sends a Task image as an MCP image block after the text", async () => {
        const storage = {
            from: () => ({
                download: async () => ({
                    data: new Blob([new Uint8Array([71, 73, 70])], {
                        type: "image/gif",
                    }),
                    error: null,
                }),
            }),
        };
        const response = await handleMcpPost(
            JSON.stringify({
                id: 4,
                jsonrpc: "2.0",
                method: "tools/call",
                params: {
                    arguments: {
                        src: "https://db.example.co/storage/v1/object/authenticated/task-media/u/t/a.gif",
                    },
                    name: "get_task_image",
                },
            }),
            { ...fakeContext(), supabase: { storage } as never }
        );
        const body = (await response.json()) as {
            result: { content: { type: string }[]; isError: boolean };
        };
        expect(body.result.isError).toBe(false);
        expect(body.result.content.map((block) => block.type)).toEqual([
            "text",
            "image",
        ]);
        // "GIF" in base64, worked out by hand.
        expect(body.result.content[1]).toEqual({
            data: "R0lG",
            mimeType: "image/gif",
            type: "image",
        });
    });

    it("rejects an oversized body", async () => {
        const response = await handleMcpPost(
            "x".repeat(300_000),
            fakeContext()
        );
        expect(response.status).toBe(413);
    });
});

describe("MCP worker security seam", () => {
    it("never mentions the service role key", () => {
        const source = readdirSync(dirname, {
            encoding: "utf8",
            recursive: true,
        })
            .filter((name) => /(?<!\.(?:test|test-helper))\.ts$/.test(name))
            .map((name) => readFileSync(path.join(dirname, name), "utf8"))
            .join("\n");

        expect(source).toMatch(/SUPABASE_PUBLISHABLE_KEY/);
        // A file in tools/ is read too.
        expect(source).toMatch(/name: "create_task"/);
        expect(source).not.toMatch(/service[_-]?role/i);
        // Tokens are verified (signature + issuer), never just decoded.
        expect(source).toMatch(/getClaims/);
        expect(source).not.toMatch(/claim_mcp_rate_limit/);
    });

    it("registers the initial PlotOps tool set", () => {
        expect(TOOLS.map((tool) => tool.name)).toEqual([
            "whoami",
            "get_guide",
            "list_projects",
            "list_boards",
            "list_members",
            "list_epics",
            "list_labels",
            "create_label",
            "list_sprints",
            "list_tasks",
            "get_task",
            "list_comments",
            "get_task_text",
            "get_task_image",
            "create_task",
            "update_task",
            "change_status",
            "add_comment",
            "update_comment",
            "delete_comment",
            "archive_task",
            "restore_task",
            "list_custom_fields",
            "set_custom_field",
            "get_task_activity",
            "watch_task",
            "unwatch_task",
            "link_tasks",
            "unlink_tasks",
        ]);
        // v1 does not delete Tasks: archive_task is the reversible way.
        // delete_comment removes only the caller's own comments (#518).
        expect(
            TOOLS.filter((tool) => tool.name.includes("delete")).map(
                (tool) => tool.name
            )
        ).toEqual(["delete_comment"]);
    });
});
