import type { BoardColumn } from "@/features/boards/model/types";
import type { Tables } from "@/shared/api/database";

type DatabaseBoardColumn = Pick<
    Tables<"board_columns">,
    "id" | "is_done" | "name"
>;

export function mapDatabaseColumn(row: DatabaseBoardColumn): BoardColumn {
    return {
        id: row.id,
        isDone: row.is_done,
        name: row.name,
    };
}

export function orderColumnsByIds(
    columns: BoardColumn[],
    columnIds: string[]
): BoardColumn[] {
    const byId = new Map(columns.map((column) => [column.id, column] as const));
    return columnIds
        .map((id) => byId.get(id))
        .filter((column): column is BoardColumn => column !== undefined);
}
