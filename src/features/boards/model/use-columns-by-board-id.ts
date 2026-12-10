// Rule: a hook returns each field in the form its sibling hooks use, here
// `useBoardColumns` (`columns`, `isLoading`, `error`, `load`). This one still
// returns a bare Map (TASK-322).
import type { QueryObserverResult } from "@tanstack/react-query";

import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";

import type { BoardsProvider } from "@/features/boards/api/boards-provider";
import type {
    BoardColumn,
    ProjectBoardRecord,
} from "@/features/boards/model/types";

import { resolveBoardsProvider } from "@/features/boards/api/resolve-boards-provider";
import { collectColumnsByBoardId } from "@/features/boards/lib/collect-columns-by-board-id";
import { boardColumnsQuery } from "@/features/boards/model/board-columns-query";
import { isGuest } from "@/features/guest-mode";

/**
 * Each request's columns, in request order. `useQueries` shares the result
 * structurally, so it stays the same array while the columns do not change
 * and the Map built from it is not rebuilt on every render.
 */
const pickColumns = (results: QueryObserverResult<BoardColumn[]>[]) =>
    results.map((result) => result.data);

/** The `useQueries` options behind `useColumnsByBoardId`: one columns request per Board. */
export function columnsByBoardIdQueries(
    provider: Pick<BoardsProvider, "fetchBoardColumns">,
    projectId: string,
    boards: readonly Pick<ProjectBoardRecord, "id">[]
) {
    return {
        combine: pickColumns,
        queries: boards.map((board) => ({
            ...boardColumnsQuery(provider, projectId, board.id),
            enabled: Boolean(projectId && board.id),
        })),
    };
}

/** Loads the columns of every given Board of a Project, keyed by Board id. */
export function useColumnsByBoardId(
    projectId: string,
    boards: readonly Pick<ProjectBoardRecord, "id">[]
): Map<string, BoardColumn[]> {
    const columnsList = useQueries(
        columnsByBoardIdQueries(
            resolveBoardsProvider(isGuest()),
            projectId,
            boards
        )
    );

    return useMemo(
        () => collectColumnsByBoardId(boards, columnsList),
        [boards, columnsList]
    );
}
