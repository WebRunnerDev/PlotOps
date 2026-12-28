import { type QueryClient, skipToken, useQuery } from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { fetchGuestTaskActivity } from "@/features/tasks/api/guest-task-activity";
import { fetchTaskActivity } from "@/features/tasks/api/task-activity-api";

export function activityKey(taskId: string) {
    return [...taskKeys.activityAll(), taskId] as const;
}

/** The drawer's Activity feeds: the database wrote their rows with the write. */
export function invalidateAllTaskActivity(queryClient: QueryClient) {
    void queryClient.invalidateQueries({
        queryKey: taskKeys.activityAll(),
    });
}

export function useTaskActivity(taskId: string | undefined, enabled: boolean) {
    const guest = isGuest();

    return useQuery({
        enabled,
        queryFn: taskId
            ? async () => {
                  if (guest) {
                      return fetchGuestTaskActivity(taskId);
                  }
                  const { data, error } = await fetchTaskActivity(taskId);
                  if (error) throw error;
                  return data ?? [];
              }
            : skipToken,
        queryKey: activityKey(taskId ?? ""),
    });
}
