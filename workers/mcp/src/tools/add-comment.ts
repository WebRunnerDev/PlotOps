import { TASK_COMMENT_MAX_LENGTH } from "@domain/text-limits.ts";
import { z } from "zod";

import { assertRichText, RICH_TEXT_SCHEMA_DESCRIPTION } from "../rich-text.ts";
import { rpcResult } from "../supabase.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    optionalUuid,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const ADD_COMMENT_INPUT = z.strictObject({
    body: z.string().describe(RICH_TEXT_SCHEMA_DESCRIPTION),
    parent_id: z.string().optional(),
    task_id: z.string(),
});

export const ADD_COMMENT_TOOL = defineTool({
    description:
        "Add a comment on a task. Optional parent_id replies to a root comment (one level).",
    handler: addComment,
    input: ADD_COMMENT_INPUT,
    name: "add_comment",
    readOnly: false,
});

async function addComment(
    arguments_: z.infer<typeof ADD_COMMENT_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const body = nonBlank(arguments_.body, "body");
    if (body.length > TASK_COMMENT_MAX_LENGTH) {
        throw new ToolInputError("body is too long");
    }
    assertRichText(body, "body");
    const parentId = optionalUuid(arguments_.parent_id, "parent_id");
    const id = await rpcResult(
        context.supabase.rpc("add_task_comment", {
            p_body: body,
            p_parent_id: parentId,
            p_task_id: taskId,
        })
    );
    return {
        resourceId: typeof id === "string" ? id : null,
        resourceType: "comment",
        text: jsonText({
            comment_id: id,
            parent_id: parentId,
            task_id: taskId,
        }),
    };
}
