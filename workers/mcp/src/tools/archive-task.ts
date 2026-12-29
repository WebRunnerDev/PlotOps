import { z } from "zod";

import { refusedAs } from "../refusals.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

/** Archive refusals (`archive_tasks`, the archive guard), in Role terms. */
const ARCHIVE_REFUSED = "Only Manager+ can archive Tasks";

/** `archive_tasks` takes at most 100 Tasks per call. */
const MAX_ARCHIVE_BATCH = 100;

const ARCHIVE_TASK_INPUT = z.strictObject({
    task_ids: z.array(z.string()).min(1).max(MAX_ARCHIVE_BATCH),
});

export const ARCHIVE_TASK_TOOL = defineTool({
    description: `Archive Tasks (Manager+), as the app does: reversible with restore_task, never a delete. Archiving removes a Task from its Sprint. A Parent Task is refused while it has active Subtasks unless they are archived in the same call. At most ${MAX_ARCHIVE_BATCH} Tasks, all in one project.`,
    handler: archiveTask,
    input: ARCHIVE_TASK_INPUT,
    name: "archive_task",
    readOnly: false,
});

/** Soft-archive via `archive_tasks`: activity and Sprint removal server-side. */
async function archiveTask(
    arguments_: z.infer<typeof ARCHIVE_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskIds = [
        ...new Set(
            arguments_.task_ids.map((id) => requireUuid(id, "task_ids[]"))
        ),
    ];
    const { data: count, error } = await context.supabase.rpc("archive_tasks", {
        p_task_ids: taskIds,
    });
    if (error) refusedAs(error, ARCHIVE_REFUSED);
    return {
        resourceId: taskIds[0] ?? null,
        resourceType: "task",
        text: jsonText({
            archived_count: typeof count === "number" ? count : 0,
            task_ids: taskIds,
        }),
    };
}
