import { z } from "zod";

import { TASK_COMMENT_PAGE_SIZE } from "../limits.ts";
import {
    clipComments,
    CLIPPED_NOTICE,
    commentImages,
    loadCommentPage,
} from "../task-content.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const LIST_COMMENTS_INPUT = z.strictObject({
    offset: z
        .int()
        .min(0)
        .describe("Comments to skip, newest first (next_offset); default 0")
        .optional(),
    task_id: z.string(),
});

export const LIST_COMMENTS_TOOL = defineTool({
    description: `Read a Task's comments, newest first, ${TASK_COMMENT_PAGE_SIZE} per page from offset, clipped as get_task clips them (body_clipped: read on with get_task_text), with the images of that page's comments. get_task shows the first page: start at its comments_page.next_offset and pass each page's next_offset until it is null; total counts every comment.`,
    handler: listComments,
    input: LIST_COMMENTS_INPUT,
    name: "list_comments",
    readOnly: true,
});

async function listComments(
    arguments_: z.infer<typeof LIST_COMMENTS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const offset = arguments_.offset ?? 0;
    const { page, rows } = await loadCommentPage(taskId, offset, context);
    const comments = clipComments(rows);
    const isClipped = comments.some((comment) => "body_clipped" in comment);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            ...(isClipped ? { clipped_notice: CLIPPED_NOTICE } : {}),
            comments,
            images: commentImages(rows),
            ...page,
            task_id: taskId,
        }),
    };
}
