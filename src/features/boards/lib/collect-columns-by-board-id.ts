import type {
    BoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";

/**
 * Each Board's columns by Board id, in `boards` order, from `columnsList`
 * (one entry per Board, same order). A Board whose request has no data yet
 * (loading, disabled or failed) gets an empty list.
 */
export function collectColumnsByBoardId(
    boards: readonly Pick<ProjectBoardRecord, "id">[],
    columnsList: readonly (BoardColumn[] | undefined)[]
): Map<string, BoardColumn[]> {
    const map = new Map<string, BoardColumn[]>();
    for (const [index, board] of boards.entries()) {
        map.set(board.id, columnsList[index] ?? []);
    }
    return map;
}
