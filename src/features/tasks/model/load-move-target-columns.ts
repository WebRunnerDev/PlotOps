import type { QueryClient } from "@tanstack/react-query";

import { type BoardColumn } from "@/entities/board";
import { boardColumnsQuery, type BoardsProvider } from "@/features/boards";

/**
 * The columns of the Board the drawer is about to move a Task to. Asks the
 * provider itself rather than `fetchQuery`: offline the query retryer would
 * pause until reconnect, and it would join (retries included) a columns fetch
 * an observer already has in flight, so a failure would surface late or not
 * at all. Columns, when the Board has any, are stored under its columns key.
 */
export async function loadMoveTargetColumns(
    queryClient: QueryClient,
    provider: Pick<BoardsProvider, "fetchBoardColumns">,
    projectId: string,
    boardId: string
): Promise<BoardColumn[]> {
    const columns = await provider.fetchBoardColumns(boardId);
    if (columns.length > 0) {
        queryClient.setQueryData(
            boardColumnsQuery(provider, projectId, boardId).queryKey,
            columns
        );
    }
    return columns;
}
