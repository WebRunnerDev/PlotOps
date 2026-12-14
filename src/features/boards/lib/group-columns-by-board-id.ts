import type {
    BoardColumn,
    ProjectBoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";

/**
 * Each Board's columns by Board id, in `boards` order, from the Project-wide
 * read (`fetchProjectColumns`), each Board's columns kept in read order. A
 * Board gets an empty list while the columns are not loaded; columns of a
 * Board not in `boards` are left out.
 */
export function groupColumnsByBoardId(
    boards: readonly Pick<ProjectBoardRecord, "id">[],
    columns?: readonly ProjectBoardColumn[]
): Map<string, BoardColumn[]> {
    const map = new Map<string, BoardColumn[]>(
        boards.map((board) => [board.id, []])
    );
    for (const { boardId, ...column } of columns ?? []) {
        map.get(boardId)?.push(column);
    }
    return map;
}
