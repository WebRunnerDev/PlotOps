import { type QueryClient, useQuery } from "@tanstack/react-query";

import type { TaskDetails } from "@/entities/task";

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

/** A Task by key, archived included — the deep link's single lookup. */
export function useTaskByKey(
    projectId: string,
    taskKey: string,
    enabled = true
) {
    const provider = resolveTasksProvider(isGuest());
    const key = taskKey.trim().toUpperCase();

    return useQuery({
        enabled: Boolean(projectId && key) && enabled,
        queryFn: () => provider.fetchTaskByKey(projectId, key),
        queryKey: taskKeys.byKey(projectId, key),
    });
}

/**
 * The drawer's Description and Task Link peers, by Task id (#426): lists do
 * not carry them. Refetched with the Project's Task lists.
 */
export function useTaskDetails(projectId: string, taskId: string | undefined) {
    const provider = resolveTasksProvider(isGuest());

    return useQuery({
        enabled: Boolean(projectId && taskId),
        queryFn: () => provider.fetchTaskDetails(taskId!),
        queryKey: taskKeys.details(projectId, taskId ?? ""),
    });
}
