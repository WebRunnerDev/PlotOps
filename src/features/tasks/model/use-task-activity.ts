import { type QueryClient, skipToken, useQuery } from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTaskActivityProvider } from "@/features/tasks/api/resolve-task-activity-provider";

/** The drawer's Activity feeds: the database wrote their rows with the write. */
export function invalidateAllTaskActivity(queryClient: QueryClient) {
    void queryClient.invalidateQueries({
        queryKey: taskKeys.activityAll(),
    });
}

export function useTaskActivity(taskId: string | undefined, enabled: boolean) {
    const provider = resolveTaskActivityProvider(isGuest());

    return useQuery({
        enabled,
        queryFn: taskId ? () => provider.fetchTaskActivity(taskId) : skipToken,
        queryKey: taskKeys.activity(taskId ?? ""),
    });
}
