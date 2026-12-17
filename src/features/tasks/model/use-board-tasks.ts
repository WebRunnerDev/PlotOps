import { useQuery } from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { useTasksRealtime } from "@/features/tasks/model/use-tasks-realtime";
import { toQueryLoad } from "@/shared/lib/query-load-view";

/**
 * A Board's Tasks, kept live: read only. Writes are the narrow hooks beside
 * this one (`useCreateTask`, `useUpdateTask`, `useMoveTasks` and others);
 * they neither load the Board nor subscribe, so a page that shows Tasks
 * mounts this too. Columns and Labels come from `@/features/boards` /
 * `@/features/labels`.
 */
export function useBoardTasks(projectId: string, boardId: string) {
    const tasksProvider = resolveTasksProvider(isGuest());

    const tasksQuery = useQuery({
        enabled: Boolean(projectId && boardId),
        queryFn: () => tasksProvider.fetchBoardTasks(boardId),
        queryKey: taskKeys.board(projectId, boardId),
    });

    useTasksRealtime(projectId);

    const load = toQueryLoad(tasksQuery);

    return {
        error: tasksQuery.error ?? null,
        isLoading: tasksQuery.isLoading,
        /** The Tasks request for `resolveQueryLoadView` (`@/shared/lib/query-load-view`). */
        load,
        /** Retry after a load error. */
        refetch: () => tasksQuery.refetch(),
        tasks: tasksQuery.data?.tasks ?? [],
        /** True once board tasks have been fetched (including an empty list). */
        tasksReady: load.hasData,
    };
}
