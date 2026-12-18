import type { QueryClient } from "@tanstack/react-query";

import { boardColumnsQuery, resolveBoardsProvider } from "@/features/boards";
import { isGuest } from "@/features/guest-mode";
import { boardSprintsQuery, resolveSprintsProvider } from "@/features/sprints";
import { boardTasksQuery, resolveTasksProvider } from "@/features/tasks";

/**
 * How long data counts as fresh when a navigation (not a hover) reaches the
 * Board. Data a hover fetched had no Realtime channel behind it: the channel
 * opens with the page, and does not catch up on what it missed. A click
 * right after the hover reuses that data; an older one fetches again.
 */
const BOARD_NAVIGATION_FRESH_MS = 5000;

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
    { boardId, projectId }: { boardId: string; projectId: string },
    { preload }: { preload: boolean }
): Promise<unknown> {
    const guest = isGuest();
    // A hover keeps the client's default freshness.
    const fresh = preload ? {} : { staleTime: BOARD_NAVIGATION_FRESH_MS };

    return Promise.all([
        queryClient.prefetchQuery({
            ...boardTasksQuery(resolveTasksProvider(guest), projectId, boardId),
            ...fresh,
        }),
        queryClient.prefetchQuery({
            ...boardColumnsQuery(
                resolveBoardsProvider(guest),
                projectId,
                boardId
            ),
            ...fresh,
        }),
        queryClient.prefetchQuery({
            ...boardSprintsQuery(resolveSprintsProvider(guest), boardId),
            ...fresh,
        }),
    ]);
}
