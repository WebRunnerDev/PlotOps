import { TASK_COMMENT_MAX_LENGTH } from "@domain/text-limits.ts";
import { z } from "zod";

import { COMMENT_NOT_YOURS } from "../refusals.ts";
import { assertRichText, RICH_TEXT_SCHEMA_DESCRIPTION } from "../rich-text.ts";
import { COMMENT_SELECT } from "../task-content.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const UPDATE_COMMENT_INPUT = z.strictObject({
    body: z.string().describe(RICH_TEXT_SCHEMA_DESCRIPTION),
    comment_id: z.string(),
});

export const UPDATE_COMMENT_TOOL = defineTool({
    description:
        "Edit one of your own comments (comment_id from get_task). Other people's comments are refused.",
    handler: updateComment,
    input: UPDATE_COMMENT_INPUT,
    name: "update_comment",
    readOnly: false,
});

/** Edits one of the caller's own comments; same body rules as add_comment. */
async function updateComment(
    arguments_: z.infer<typeof UPDATE_COMMENT_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const commentId = requireUuid(arguments_.comment_id, "comment_id");
    const body = nonBlank(arguments_.body, "body");
    if (body.length > TASK_COMMENT_MAX_LENGTH) {
        throw new ToolInputError("body is too long");
    }
    assertRichText(body, "body");
    const { data, error } = await context.supabase
        .from("task_comments")
        .update({ body })
        .eq("id", commentId)
        .eq("author_id", context.user.id)
        .select(COMMENT_SELECT);
    if (error) throw new Error(error.message);
    const comment = data?.[0];
    if (!comment) throw new Error(COMMENT_NOT_YOURS);
    return {
        resourceId: commentId,
        resourceType: "comment",
        text: jsonText({ comment }),
    };
}
