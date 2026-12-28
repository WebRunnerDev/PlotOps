import { type QueryClient, skipToken, useQuery } from "@tanstack/react-query";

import type { TaskDetails } from "@/entities/task";
import type { TasksProvider } from "@/features/tasks/api/tasks-provider";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";

/**
 * Show a Description edit in the drawer's details cache while it saves. The
 * returned rollback reads the saved Description back from the server rather
 * than restoring a snapshot: with two edits in flight, the snapshot of the
 * later one is the earlier one's value, which the server may have refused
 * too (review-patterns: "Rollback restores another edit's rejected value").
 */
export function editTaskDescriptionOptimistically(
    queryClient: QueryClient,
    projectId: string,
    taskId: string,
    description: null | string
): () => Promise<void> {
    const queryKey = taskKeys.details(projectId, taskId);
    const current = queryClient.getQueryData<null | TaskDetails>(queryKey);
    if (!current) return () => Promise.resolve();

    // A fetch in flight read the old Description: drop it, as the Board does.
    void queryClient.cancelQueries({ exact: true, queryKey });
    queryClient.setQueryData<TaskDetails>(queryKey, {
        ...current,
        description: description ?? undefined,
    });
    return () => queryClient.invalidateQueries({ exact: true, queryKey });
}

/** The deep link's lookup of a Task by key, archived included. */
export function taskByKeyQueryOptions(
    provider: Pick<TasksProvider, "fetchTaskByKey">,
    projectId: string,
    taskKey: string
) {
    const key = taskKey.trim().toUpperCase();
    return {
        enabled: Boolean(projectId && key),
        // Not kept once the route leaves: a link opened again resolves only
        // from a fresh lookup, not a Task since deleted or moved. Invalidation
        // would not do: an unwatched query serves its old data first.
        gcTime: 0,
        queryFn: () => provider.fetchTaskByKey(projectId, key),
        queryKey: taskKeys.byKey(projectId, key),
    };
}

/** A Task by key, archived included — the deep link's single lookup. */
export function useTaskByKey(
    projectId: string,
    taskKey: string,
    enabled = true
) {
    const options = taskByKeyQueryOptions(
        resolveTasksProvider(isGuest()),
        projectId,
        taskKey
    );
    return useQuery({ ...options, enabled: options.enabled && enabled });
}

/**
 * The drawer's Description and Task Link peers, by Task id (#426): lists do
 * not carry them. Refetched with the Project's Task lists.
 */
export function useTaskDetails(projectId: string, taskId: string | undefined) {
    const provider = resolveTasksProvider(isGuest());

    return useQuery({
        queryFn:
            projectId && taskId
                ? () => provider.fetchTaskDetails(taskId)
                : skipToken,
        queryKey: taskKeys.details(projectId, taskId ?? ""),
    });
}
