import { z } from "zod";

import { refusedAs } from "../refusals.ts";
import { TASK_DETAIL_SELECT } from "../selects.ts";
import { TASK_ECHO_DESCRIPTION, taskPreviewOf } from "../task-content.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const RESTORE_REFUSED = "Only Manager+ can restore Tasks";

const RESTORE_TASK_INPUT = z.strictObject({ task_id: z.string() });

export const RESTORE_TASK_TOOL = defineTool({
    description: `Restore an archived Task: back on its board (its column, or the first column if that column is gone), at the end of the column, in the Backlog — not back into a Sprint, except a Subtask, which rejoins its Parent Task's open Sprint. Find archived Tasks with list_tasks include_archived. Returns the task. ${TASK_ECHO_DESCRIPTION}`,
    handler: restoreTask,
    input: RESTORE_TASK_INPUT,
    name: "restore_task",
    readOnly: false,
});

/**
 * Restores an archived Task as the app does (`restoreTaskRecord`): back on
 * its Board, in its column if the Board still has it (else the first one),
 * at the end of that column, and in the Backlog — archive cleared its Sprint —
 * except a Subtask, which the archive guard returns to its Parent Task's
 * Draft or Active Sprint.
 */
async function restoreTask(
    arguments_: z.infer<typeof RESTORE_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const { data: rows, error } = await context.supabase
        .from("tasks")
        .select("id, board_id, status, archived_at")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const task = rows?.[0];
    if (!task) throw new Error("Task not found");
    if (!task.archived_at) throw new ToolInputError("Task is not archived");

    const { data: columns, error: columnsError } = await context.supabase
        .from("board_columns")
        .select("id")
        .eq("board_id", task.board_id)
        .order("position");
    if (columnsError) throw new Error(columnsError.message);
    const columnIds = (columns ?? []).map((column) => column.id);
    const status = columnIds.includes(task.status) ? task.status : columnIds[0];
    if (!status) throw new Error("Cannot restore task: board has no columns");

    const { data: last, error: lastError } = await context.supabase
        .from("tasks")
        .select("position")
        .eq("board_id", task.board_id)
        .eq("status", status)
        .is("archived_at", null)
        .order("position", { ascending: false })
        .limit(1);
    if (lastError) throw new Error(lastError.message);
    const position = (last?.[0]?.position ?? -1) + 1;

    // RLS filters a Viewer's update to no row without an error; the archive
    // guard raises 42501 for a Contributor.
    const { data: restoredRows, error: restoreError } = await context.supabase
        .from("tasks")
        .update({ archived_at: null, position, status })
        .eq("id", taskId)
        .not("archived_at", "is", null)
        .select("id");
    if (restoreError) refusedAs(restoreError, RESTORE_REFUSED);
    if (!restoredRows || restoredRows.length === 0) {
        throw new Error(RESTORE_REFUSED);
    }

    const { data: restored, error: fetchError } = await context.supabase
        .from("tasks")
        .select(TASK_DETAIL_SELECT)
        .eq("id", taskId)
        .single();
    if (fetchError) throw new Error(fetchError.message);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task: restored && taskPreviewOf(restored) }),
    };
}
