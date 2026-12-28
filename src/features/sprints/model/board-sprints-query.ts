import { queryOptions } from "@tanstack/react-query";

import type { SprintsProvider } from "@/features/sprints/api/sprints-provider";

import { sprintKeys } from "@/features/sprints/model/query-keys";

/**
 * The one Sprints request of a Board: its cache key and how it loads.
 * Every read of a Board's Sprints uses this; an option added here reaches all
 * of them, call-site options (`enabled`, `staleTime`) go next to the spread.
 */
export function boardSprintsQuery(
    provider: Pick<SprintsProvider, "fetchBoardSprints">,
    boardId: string
) {
    return queryOptions({
        queryFn: () => provider.fetchBoardSprints(boardId),
        queryKey: sprintKeys.board(boardId),
    });
}
