import { z } from "zod";

import {
    defineTool,
    jsonText,
    requireUuid,
    type ToolContext,
    type ToolResult,
} from "./tool-io.ts";

const LIST_BOARDS_INPUT = z.strictObject({ project_id: z.string() });

export const LIST_BOARDS_TOOL = defineTool({
    description:
        "List boards in a project, including columns (id, name, is_done).",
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
        .select("id, name, position, project_id, is_development")
        .eq("project_id", projectId)
        .order("position");
    if (boardsError) throw new Error(boardsError.message);

    const boardIds = (boards ?? []).map((board: { id: string }) => board.id);
    if (boardIds.length === 0) {
        return { text: jsonText({ boards: [] }) };
    }

    const { data: columns, error: columnsError } = await context.supabase
        .from("board_columns")
        .select("id, name, position, is_done, board_id")
        .in("board_id", boardIds)
        .order("position");
    if (columnsError) throw new Error(columnsError.message);

    const columnsByBoard = new Map<string, unknown[]>();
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
            boards: (boards ?? []).map((board: { id: string }) => ({
                ...board,
                columns: columnsByBoard.get(board.id) ?? [],
            })),
        }),
    };
}
