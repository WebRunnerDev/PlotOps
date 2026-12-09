import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";

import type {
    BoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";

import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { boardColumnsQuery } from "@/features/boards/model/board-columns-query";
import { isGuest } from "@/features/guest-mode";

/**
 * Each Board's columns by Board id, in `boards` order. A Board whose request
 * has no data yet (loading, disabled or failed) gets an empty list.
 */
export function collectColumnsByBoardId(
    boards: readonly Pick<ProjectBoardRecord, "id">[],
    results: readonly { data?: BoardColumn[] }[]
): Map<string, BoardColumn[]> {
    const map = new Map<string, BoardColumn[]>();
    for (const [index, board] of boards.entries()) {
        map.set(board.id, results[index]?.data ?? []);
    }
    return map;
}

/** Loads the columns of every given Board of a Project, keyed by Board id. */
export function useColumnsByBoardId(
    projectId: string,
    boards: readonly Pick<ProjectBoardRecord, "id">[]
): Map<string, BoardColumn[]> {
    const boardsProvider = resolveBoardsProvider(isGuest());
    const columnQueries = useQueries({
        queries: boards.map((board) => ({
            ...boardColumnsQuery(boardsProvider, projectId, board.id),
            enabled: Boolean(projectId && board.id),
        })),
    });

    return useMemo(
        () => collectColumnsByBoardId(boards, columnQueries),
        [boards, columnQueries]
    );
}
