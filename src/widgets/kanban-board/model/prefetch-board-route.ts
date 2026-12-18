import type { QueryClient } from "@tanstack/react-query";

import { boardColumnsQuery, resolveBoardsProvider } from "@/features/boards";
import { isGuest } from "@/features/guest-mode";
import { boardSprintsQuery, resolveSprintsProvider } from "@/features/sprints";
import { boardTasksQuery, resolveTasksProvider } from "@/features/tasks";

/**
 * Starts loading what the Board, Backlog and Sprints pages all read — the
 * Board's Tasks, columns and Sprints — from the Board route's loader, so the
 * requests run beside the page's code chunk, from the first hover on a link.
 *
 * Not awaited by the loader: the page keeps its own loading state, and a
 * failed request shows the page's error, not the router's. Each request
 * spreads the query the page's hook spreads, so the page finds it in the
 * cache, in flight or fresh, and sends no second one.
 */
export function prefetchBoardRoute(
    queryClient: QueryClient,
    { boardId, projectId }: { boardId: string; projectId: string }
): Promise<unknown> {
    const guest = isGuest();

    return Promise.all([
        queryClient.prefetchQuery(
            boardTasksQuery(resolveTasksProvider(guest), projectId, boardId)
        ),
        queryClient.prefetchQuery(
            boardColumnsQuery(resolveBoardsProvider(guest), projectId, boardId)
        ),
        queryClient.prefetchQuery(
            boardSprintsQuery(resolveSprintsProvider(guest), boardId)
        ),
    ]);
}
