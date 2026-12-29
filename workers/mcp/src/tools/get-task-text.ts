import { z } from "zod";

import { TASK_TEXT_PAGE_LENGTH } from "../limits.ts";
import { pageEnd } from "../task-content.ts";
import {
    defineTool,
    jsonText,
    optionalUuid,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const GET_TASK_TEXT_INPUT = z.strictObject({
    comment_id: z
        .string()
        .describe(
            "A comment's id from get_task or list_comments; omit for the description"
        )
        .optional(),
    field_id: z
        .string()
        .describe(
            "A Custom field's field_id from get_task custom_fields; omit for the description"
        )
        .optional(),
    offset: z
        .int()
        .min(0)
        .describe("Character offset to start at (next_offset); default 0")
        .optional(),
    task_id: z.string(),
});

export const GET_TASK_TEXT_TOOL = defineTool({
    description: `Read a Task's description, one comment's body (comment_id) or one Custom field value (field_id) as stored, in pages of up to ${TASK_TEXT_PAGE_LENGTH} characters from offset. Start at the next_offset get_task or list_comments gave in description_clipped / body_clipped / value_clipped, then pass each page's next_offset until it is null; the pages join into the exact stored text.`,
    handler: getTaskText,
    input: GET_TASK_TEXT_INPUT,
    name: "get_task_text",
    readOnly: true,
});

async function getTaskText(
    arguments_: z.infer<typeof GET_TASK_TEXT_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const commentId = optionalUuid(arguments_.comment_id, "comment_id");
    const fieldId = optionalUuid(arguments_.field_id, "field_id");
    if (commentId && fieldId) {
        throw new ToolInputError("Pass comment_id or field_id, not both");
    }
    const offset = arguments_.offset ?? 0;
    const text = await storedText(taskId, { commentId, fieldId }, context);
    // A page of get_task_text always moves on: inside one tag longer than a
    // page (say an inline data: image) it ends at the page length.
    const safeEnd = pageEnd(text, offset, TASK_TEXT_PAGE_LENGTH);
    const end =
        safeEnd > offset
            ? safeEnd
            : Math.min(text.length, offset + TASK_TEXT_PAGE_LENGTH);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            comment_id: commentId ?? null,
            field_id: fieldId ?? null,
            length: text.length,
            next_offset: end < text.length ? end : null,
            offset,
            task_id: taskId,
            text: text.slice(offset, end),
        }),
    };
}

async function storedText(
    taskId: string,
    { commentId, fieldId }: { commentId?: string; fieldId?: string },
    context: ToolContext
): Promise<string> {
    if (fieldId) {
        const { data, error } = await context.supabase
            .from("task_custom_field_values")
            .select("field_id, value")
            .eq("task_id", taskId)
            .eq("field_id", fieldId)
            .limit(1);
        if (error) throw new Error(error.message);
        const field = data?.[0];
        if (!field) throw new Error("Custom field has no value on this Task");
        return field.value;
    }
    if (commentId) {
        const { data, error } = await context.supabase
            .from("task_comments")
            .select("id, body")
            .eq("id", commentId)
            .eq("task_id", taskId)
            .limit(1);
        if (error) throw new Error(error.message);
        const comment = data?.[0];
        if (!comment) throw new Error("Comment not found on this Task");
        return comment.body;
    }
    const { data, error } = await context.supabase
        .from("tasks")
        .select("id, description")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const task = data?.[0];
    if (!task) throw new Error("Task not found");
    return task.description ?? "";
}
