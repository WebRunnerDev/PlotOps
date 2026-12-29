import { TASK_LINK_KINDS } from "@domain/task-values.ts";
import { z } from "zod";

import { rpcResult } from "../supabase.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const LINK_TASKS_INPUT = z.strictObject({
    kind: z.enum(TASK_LINK_KINDS),
    source_task_id: z.string(),
    target_task_id: z.string(),
});

export const LINK_TASKS_TOOL = defineTool({
    description:
        "Link two tasks in the same project, as in the task drawer. kind blocks: source blocks target (target cannot enter Done while source is open; cycles rejected). kind relates_to: undirected. Parent/Subtask pairs cannot be linked — use parent_id instead.",
    handler: linkTasks,
    input: LINK_TASKS_INPUT,
    name: "link_tasks",
    readOnly: false,
});

async function linkTasks(
    arguments_: z.infer<typeof LINK_TASKS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const sourceId = requireUuid(arguments_.source_task_id, "source_task_id");
    const targetId = requireUuid(arguments_.target_task_id, "target_task_id");
    const { kind } = arguments_;
    if (sourceId === targetId) {
        throw new ToolInputError("A Task cannot link to itself");
    }
    const id = await rpcResult(
        context.supabase.rpc("create_task_link", {
            p_kind: kind,
            p_source_task_id: sourceId,
            p_target_task_id: targetId,
        })
    );
    return {
        resourceId: sourceId,
        resourceType: "task",
        text: jsonText({
            kind,
            link_id: id,
            source_task_id: sourceId,
            target_task_id: targetId,
        }),
    };
}
