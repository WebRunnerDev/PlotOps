import { z } from "zod";

import { mergeTargetColumnOf } from "../merge-target.ts";
import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "../tool-io.ts";

type BoardColumn = {
    id: string;
    is_done: boolean;
    name: string;
    position: number;
};

const LIST_BOARDS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_BOARDS_TOOL = defineTool({
    description:
        "List boards in a project, including columns (id, name, is_done) and merge_target_column (id, name): where PlotOps itself moves a Task once all its PRs are merged into the Base branch; null = a merge moves nothing. Epics never move.",
    handler: listBoards,
    input: LIST_BOARDS_INPUT,
    name: "list_boards",
    readOnly: true,
});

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
