import { z } from "zod";

import { refusedAs, WATCH_REFUSED } from "../refusals.ts";
import {
    defineTool,
    jsonText,
    optionalUuid,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const WATCH_TASK_INPUT = z.strictObject({
    task_id: z.string(),
    user_id: z.string().optional(),
});

export const WATCH_TASK_TOOL = defineTool({
    description:
        "Watch a task (get its Notifications). Default: you. user_id (list_members) adds a Watch for another member — Contributor+ only.",
    handler: watchTask,
    input: WATCH_TASK_INPUT,
    name: "watch_task",
    readOnly: false,
});

/** Adds a Watch as the app does (`addTaskWatch`); RLS holds the Role rules. */
async function watchTask(
    arguments_: z.infer<typeof WATCH_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const userId =
        optionalUuid(arguments_.user_id, "user_id") ?? context.user.id;
    const { data: tasks, error: taskError } = await context.supabase
        .from("tasks")
        .select("id, project_id")
        .eq("id", taskId)
        .limit(1);
    if (taskError) throw new Error(taskError.message);
    const task = tasks?.[0];
    if (!task) throw new Error("Task not found");

    const { error } = await context.supabase.from("task_watchers").upsert(
        { project_id: task.project_id, task_id: taskId, user_id: userId },
        // DO NOTHING on an existing Watch: DO UPDATE would hit the
        // self-only UPDATE policy and refuse a Manager's re-add.
        { ignoreDuplicates: true, onConflict: "task_id,user_id" }
    );
    if (error) refusedAs(error, WATCH_REFUSED);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task_id: taskId, user_id: userId, watching: true }),
    };
}
