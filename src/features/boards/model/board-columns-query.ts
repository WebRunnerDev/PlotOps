import { queryOptions } from "@tanstack/react-query";

import type { BoardsProvider } from "@/features/boards/api/boards-provider";

import { boardKeys } from "@/features/boards/model/query-keys";

/**
 * The one columns request of a Board: its cache key and how it loads. Every
 * `useQuery` / `useQueries` / `fetchQuery` on a Board's columns spreads this,
 * so the key the column invalidations hit and the fetch behind it cannot
 * drift apart between call sites. Call-site options (`enabled`, `staleTime`)
 * go next to the spread.
 */
export function boardColumnsQuery(
    provider: Pick<BoardsProvider, "fetchBoardColumns">,
    projectId: string,
    boardId: string
) {
    return queryOptions({
        queryFn: () => provider.fetchBoardColumns(boardId),
        queryKey: boardKeys.columns(projectId, boardId),
    });
}
