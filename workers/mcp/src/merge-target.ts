import type { ToolContext } from "./tool-io.ts";

import {
    type MergeTargetBoard,
    resolveMergeTarget,
} from "../../../supabase/functions/github-webhook/merge-sync.ts";

/** A Board's merge setting; its Base branches are there only on a Development Board. */
type MergeBoard = MergeTargetBoard & {
    board_repositories: { base_branch: string }[];
};

type MergeTargetColumn = { id: string; name: string };

/**
 * The column a merge moves this Task to, null when none does. Undefined when
 * the Task or its Board cannot be read: change_status leaves the field out
 * then, since null would say that a merge moves nothing.
 */
export async function loadMergeTargetColumn(
    task: null | { board_id: string; task_type: string },
    context: ToolContext
): Promise<MergeTargetColumn | null | undefined> {
    if (!task) return undefined;
    // As mayMoveOnMerge: an Epic never moves.
    if (task.task_type === "epic") return null;
    const [{ data: board }, { data: columns }] = await Promise.all([
        context.supabase
            .from("boards")
            .select(
                "merge_target_mode, merge_target_column_id, board_repositories(base_branch)"
            )
            .eq("id", task.board_id)
            .single(),
        context.supabase
            .from("board_columns")
            .select("id, name, position")
            .eq("board_id", task.board_id),
    ]);
    if (!board || !columns) return undefined;
    return mergeTargetColumnOf(board, columns);
}

/**
 * The Board's merge target column by the webhook's own rule (ADR 0033). A PR
 * counts as merged only in the Board's Base branch, so a Board without one
 * (not a Development Board, or no Repository) gets null: no merge moves a Task
 * there. The webhook can still move one when its last open PR is closed without
 * merge and another PR was merged earlier.
 */
export function mergeTargetColumnOf(
    board: MergeBoard,
    columns: { id: string; name: string; position: number }[]
): MergeTargetColumn | null {
    if (board.board_repositories.length === 0) return null;
    const target = resolveMergeTarget(board, columns);
    if (target.kind !== "column") return null;
    const column = columns.find((item) => item.id === target.columnId);
    return column ? { id: column.id, name: column.name } : null;
}
