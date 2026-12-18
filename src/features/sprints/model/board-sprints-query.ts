import { queryOptions } from "@tanstack/react-query";

import type { SprintsProvider } from "@/features/sprints/api/sprints-provider";

import { sprintKeys } from "@/features/sprints/model/query-keys";

/**
 * The one Sprints request of a Board: its cache key and how it loads.
 * `useBoardSprints` and the Board route's prefetch both spread this.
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
