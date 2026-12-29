import { z } from "zod";

import { COMMENT_NOT_YOURS } from "../refusals.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const DELETE_COMMENT_INPUT = z.strictObject({ comment_id: z.string() });

export const DELETE_COMMENT_TOOL = defineTool({
    description:
        "Delete one of your own comments (comment_id from get_task). Other people's comments are refused.",
    handler: deleteComment,
    input: DELETE_COMMENT_INPUT,
    name: "delete_comment",
    readOnly: false,
});

/** Deletes one of the caller's own comments. */
async function deleteComment(
    arguments_: z.infer<typeof DELETE_COMMENT_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const commentId = requireUuid(arguments_.comment_id, "comment_id");
    const { data, error } = await context.supabase
        .from("task_comments")
        .delete()
        .eq("id", commentId)
        .eq("author_id", context.user.id)
        .select("id");
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) throw new Error(COMMENT_NOT_YOURS);
    return {
        resourceId: commentId,
        resourceType: "comment",
        text: jsonText({ comment_id: commentId, deleted: true }),
    };
}
