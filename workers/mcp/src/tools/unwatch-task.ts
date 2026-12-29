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

const UNWATCH_TASK_INPUT = z.strictObject({
    task_id: z.string(),
    user_id: z.string().optional(),
});

export const UNWATCH_TASK_TOOL = defineTool({
    description:
        "Stop watching a task. Default: you. user_id removes another member's Watch — Contributor+ only.",
    handler: unwatchTask,
    input: UNWATCH_TASK_INPUT,
    name: "unwatch_task",
    readOnly: false,
});

/**
 * Removes a Watch (`removeTaskWatch`). RLS hides a Watch the caller may not
 * remove, so an empty delete is checked: a Watch still there was refused.
 */
async function unwatchTask(
    arguments_: z.infer<typeof UNWATCH_TASK_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const userId =
        optionalUuid(arguments_.user_id, "user_id") ?? context.user.id;
    const { data, error } = await context.supabase
        .from("task_watchers")
        .delete()
        .eq("task_id", taskId)
        .eq("user_id", userId)
        .select("user_id");
    if (error) refusedAs(error, WATCH_REFUSED);
    if (!data || data.length === 0) {
        const { data: still, error: stillError } = await context.supabase
            .from("task_watchers")
            .select("user_id")
            .eq("task_id", taskId)
            .eq("user_id", userId)
            .limit(1);
        if (stillError) throw new Error(stillError.message);
        if (still && still.length > 0) throw new Error(WATCH_REFUSED);
    }
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({ task_id: taskId, user_id: userId, watching: false }),
    };
}
