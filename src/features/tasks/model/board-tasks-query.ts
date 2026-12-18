import { queryOptions } from "@tanstack/react-query";

import type { TasksProvider } from "@/features/tasks/api/tasks-provider";

import { taskKeys } from "@/entities/task";

/**
 * The one Tasks request of a Board: its cache key and how it loads.
 * `useBoardTasks` and the Board route's prefetch both spread this, so a
 * prefetched list is the one the page reads, with no second request.
 */
export function boardTasksQuery(
    provider: Pick<TasksProvider, "fetchBoardTasks">,
    projectId: string,
    boardId: string
) {
    return queryOptions({
        queryFn: () => provider.fetchBoardTasks(boardId),
        queryKey: taskKeys.board(projectId, boardId),
    });
}
