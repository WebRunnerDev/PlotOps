import { z } from "zod";

import {
    type MergeTargetBoard,
    resolveMergeTarget,
} from "../../../supabase/functions/github-webhook/merge-sync.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "./tool-io.ts";

type BoardColumn = {
    id: string;
    is_done: boolean;
    name: string;
    position: number;
};

/** A Board's merge setting; its Base branches are there only on a Development Board. */
type MergeBoard = MergeTargetBoard & {
    board_repositories: { base_branch: string }[];
};

type MergeTargetColumn = { id: string; name: string };

const LIST_BOARDS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_BOARDS_TOOL = defineTool({
    description:
        "List boards in a project, including columns (id, name, is_done) and merge_target_column (id, name): where PlotOps itself moves a Task once all its PRs are merged into the Base branch; null = a merge moves nothing. Epics never move.",
    handler: listBoards,
    input: LIST_BOARDS_INPUT,
    name: "list_boards",
    readOnly: true,
});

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

async function listBoards(
    arguments_: z.infer<typeof LIST_BOARDS_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const projectId = requireUuid(arguments_.project_id, "project_id");
    const { data: boards, error: boardsError } = await context.supabase
        .from("boards")
        .select(
            "id, name, position, project_id, is_development, merge_target_mode, merge_target_column_id, board_repositories(base_branch)"
        )
        .eq("project_id", projectId)
        .order("position");
    if (boardsError) throw new Error(boardsError.message);

    const boardIds = (boards ?? []).map((board) => board.id);
    if (boardIds.length === 0) {
        return { text: jsonText({ boards: [] }) };
    }

    const { data: columns, error: columnsError } = await context.supabase
        .from("board_columns")
        .select("id, name, position, is_done, board_id")
        .in("board_id", boardIds)
        .order("position");
    if (columnsError) throw new Error(columnsError.message);

    const columnsByBoard = new Map<string, BoardColumn[]>();
    for (const column of columns ?? []) {
        const list = columnsByBoard.get(column.board_id) ?? [];
        list.push({
            id: column.id,
            is_done: column.is_done,
            name: column.name,
            position: column.position,
        });
        columnsByBoard.set(column.board_id, list);
    }

    return {
        text: jsonText({
            boards: (boards ?? []).map((board) => {
                const boardColumns = columnsByBoard.get(board.id) ?? [];
                return {
                    columns: boardColumns,
                    id: board.id,
                    is_development: board.is_development,
                    merge_target_column: mergeTargetColumnOf(
                        board,
                        boardColumns
                    ),
                    name: board.name,
                    position: board.position,
                    project_id: board.project_id,
                };
            }),
        }),
    };
}

/**
 * The Board's merge target column by the webhook's own rule (ADR 0033). A PR
 * counts as merged only in the Board's Base branch, so a Board without one
 * (not a Development Board, or no Repository) gets null: no merge moves a Task
 * there. The webhook can still move one when its last open PR is closed without
 * merge and another PR was merged earlier.
 */
function mergeTargetColumnOf(
    board: MergeBoard,
    columns: Omit<BoardColumn, "is_done">[]
): MergeTargetColumn | null {
    if (board.board_repositories.length === 0) return null;
    const target = resolveMergeTarget(board, columns);
    if (target.kind !== "column") return null;
    const column = columns.find((item) => item.id === target.columnId);
    return column ? { id: column.id, name: column.name } : null;
}
