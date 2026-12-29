import { z } from "zod";

import { GIT_NAMING_DESCRIPTION, gitNamingOf } from "../git-naming.ts";
import { loadMergeTargetColumn } from "../merge-target.ts";
import { rpcResult } from "../supabase.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

const CHANGE_STATUS_INPUT = z.strictObject({
    column_id: z.string().describe("Target board column id"),
    task_id: z.string(),
});

export const CHANGE_STATUS_TOOL = defineTool({
    description: `Move a task to another board column (status). Appends at the end of the column. Uses the same Done-column gates as the kanban board. Returns merge_target_column (id, name): where PlotOps itself moves this Task once all its PRs are merged into the Base branch; null = a merge does not move it. A key only in the PR body needs a closing keyword (Closes KEY) for that move. ${GIT_NAMING_DESCRIPTION}`,
    handler: changeStatus,
    input: CHANGE_STATUS_INPUT,
    name: "change_status",
    readOnly: false,
});

async function changeStatus(
    arguments_: z.infer<typeof CHANGE_STATUS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const columnId = nonBlank(arguments_.column_id, "column_id");
    await rpcResult(
        context.supabase.rpc("change_task_status", {
            p_column_id: columnId,
            p_task_id: taskId,
        })
    );

    // Naming and the merge target are hints: the status change already
    // succeeded, so a failed lookup only drops them.
    const { data: task } = await context.supabase
        .from("tasks")
        .select("task_key, title, task_type, board_id")
        .eq("id", taskId)
        .single();

    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            column_id: columnId,
            git: gitNamingOf(task),
            merge_target_column: await loadMergeTargetColumn(task, context),
            task_id: taskId,
        }),
    };
}
