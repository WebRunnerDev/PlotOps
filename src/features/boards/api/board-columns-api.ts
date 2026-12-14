import type {
    BoardColumn,
    ProjectBoardColumn,
} from "@/features/boards/model/types";

import { supabase } from "@/shared/api/supabase";

import { type DatabaseBoardColumn, mapDatabaseColumn } from "./board-mappers";

export async function createBoardColumn(
    projectId: string,
    boardId: string,
    name: string
) {
    const id = `col_${crypto.randomUUID().slice(0, 8)}`;

    const { data: existing, error: existingError } = await supabase
        .from("board_columns")
        .select("position")
        .eq("board_id", boardId)
        .order("position", { ascending: false })
        .limit(1);

    if (existingError) throw existingError;

    const position = (existing?.[0]?.position ?? -1) + 1;

    const { error } = await supabase.from("board_columns").insert({
        board_id: boardId,
        id,
        name,
        position,
        project_id: projectId,
    });

    if (error) throw error;
    return id;
}

/**
 * Deletes a Board column. Every Task on it — including ones hidden by filters
 * and archived ones — moves to `moveTasksTo`, or to the Board's first
 * remaining column when it is omitted. Resolves to the number of Tasks moved.
 */
export async function deleteBoardColumn(
    boardId: string,
    columnId: string,
    moveTasksTo?: string
): Promise<number> {
    const { data, error } = await supabase.rpc("delete_board_column", {
        p_board_id: boardId,
        p_column_id: columnId,
        ...(moveTasksTo ? { p_move_tasks_to: moveTasksTo } : {}),
    });

    if (error) throw error;
    return data ?? 0;
}

export async function fetchBoardColumnIds(boardId: string): Promise<string[]> {
    const columns = await fetchBoardColumnSummaries(boardId);
    return columns.map((column) => column.id);
}

/**
 * Reads a Board's columns and never writes. Boards get their default columns
 * when they are created (`create_board_with_columns`,
 * `handle_new_project_board`), so a Board without columns shows empty instead
 * of being seeded here: a seed on read failed RLS for a Viewer and raced on the
 * primary key across tabs.
 */
export async function fetchBoardColumns(
    boardId: string
): Promise<BoardColumn[]> {
    const { data, error } = await supabase
        .from("board_columns")
        .select("id, project_id, board_id, name, position, is_done")
        .eq("board_id", boardId)
        .order("position", { ascending: true });

    if (error) throw error;
    return ((data ?? []) as DatabaseBoardColumn[]).map((row) =>
        mapDatabaseColumn(row)
    );
}

/** Lightweight column list for move-to-Board UI. */
export async function fetchBoardColumnSummaries(
    boardId: string
): Promise<BoardColumn[]> {
    const { data, error } = await supabase
        .from("board_columns")
        .select("id, name, is_done")
        .eq("board_id", boardId)
        .order("position", { ascending: true });

    if (error) throw error;
    return (data ?? []).map((row) => ({
        id: row.id as string,
        isDone: Boolean(row.is_done),
        name: row.name as string,
    }));
}

/**
 * The columns of every Board of a Project in one request, ordered by Board
 * then position: views that show Tasks of several Boards (Task drawer, list
 * page) read this instead of one request per Board.
 */
export async function fetchProjectColumns(
    projectId: string
): Promise<ProjectBoardColumn[]> {
    const { data, error } = await supabase
        .from("board_columns")
        .select("id, board_id, name, is_done")
        .eq("project_id", projectId)
        .order("board_id", { ascending: true })
        .order("position", { ascending: true });

    if (error) throw error;
    return (data ?? []).map((row) => ({
        boardId: row.board_id as string,
        id: row.id as string,
        isDone: Boolean(row.is_done),
        name: row.name as string,
    }));
}

export async function renameBoardColumn(
    boardId: string,
    columnId: string,
    name: string
) {
    const { error } = await supabase
        .from("board_columns")
        .update({ name })
        .eq("board_id", boardId)
        .eq("id", columnId);

    if (error) throw error;
}

export async function reorderBoardColumns(
    boardId: string,
    columnIds: string[]
) {
    const { error } = await supabase.rpc("reorder_board_columns", {
        p_board_id: boardId,
        p_column_ids: columnIds,
    });

    if (error) throw error;
}

/**
 * Marks `columnId` as the board’s Done column (clears any previous).
 * Pass `null` to clear Done (Close falls back to the rightmost column).
 */
export async function setBoardDoneColumn(
    boardId: string,
    columnId: null | string
) {
    const { error } = await supabase.rpc("set_board_done_column", {
        p_board_id: boardId,
        p_column_id: columnId,
    });

    if (error) throw error;
}
