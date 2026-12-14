import type { QueryClient } from "@tanstack/react-query";

import { boardKeys } from "./query-keys";

/** Refresh Board columns for a Project — not Board list, Labels, or Tasks. */
export function invalidateBoardColumns(
    queryClient: QueryClient,
    projectId: string
) {
    void queryClient.invalidateQueries({
        queryKey: [...boardKeys.all, "columns", projectId],
    });
}

/**
 * A Board was added or deleted: refresh the Board list and the columns of
 * every Board of the Project. That columns key does not name its Boards, so
 * a new Board does not change it, and Guest Mode has no Realtime to refresh
 * it: without this, a new Board read as having no columns for up to the
 * query's stale time.
 */
export function invalidateBoardSetChange(
    queryClient: QueryClient,
    projectId: string
) {
    invalidateProjectBoards(queryClient, projectId);
    void queryClient.invalidateQueries({
        exact: true,
        queryKey: boardKeys.projectColumns(projectId),
    });
}

/** Refresh Project Board list only — not columns or Tasks. */
export function invalidateProjectBoards(
    queryClient: QueryClient,
    projectId: string
) {
    void queryClient.invalidateQueries({
        queryKey: boardKeys.list(projectId),
    });
}
