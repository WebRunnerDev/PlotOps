import type { BoardColumn } from "@/features/boards/model/types";

import { DEFAULT_KANBAN_COLUMNS } from "@/features/boards/model/constants";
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

export async function fetchBoardColumns(
    projectId: string,
    boardId: string
): Promise<BoardColumn[]> {
    await ensureDefaultColumns(projectId, boardId);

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

/** Lightweight column list for move-to-Board UI (no default-column seed). */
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
        // Generated types make every SQL argument non-null; null clears Done.
        p_column_id: columnId as string,
    });

    if (error) throw error;
}

async function ensureDefaultColumns(projectId: string, boardId: string) {
    const { count, error } = await supabase
        .from("board_columns")
        .select("id", { count: "exact", head: true })
        .eq("board_id", boardId);

    if (error) throw error;
    if ((count ?? 0) > 0) return;

    const rows = DEFAULT_KANBAN_COLUMNS.map((column, index) => ({
        board_id: boardId,
        id: column.id,
        is_done: column.isDone,
        name: column.name,
        position: index,
        project_id: projectId,
    }));

    const { error: insertError } = await supabase
        .from("board_columns")
        .insert(rows);

    if (insertError) throw insertError;
}
