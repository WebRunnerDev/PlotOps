import {
    type QueryClient,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { fetchGuestTaskActivity } from "@/features/tasks/api/guest-task-activity";
import { fetchTaskActivity } from "@/features/tasks/api/task-activity-api";

export function activityKey(taskId: string) {
    return [...taskKeys.all, "activity", taskId] as const;
}

/** The drawer's Activity feeds: the database wrote their rows with the write. */
export function invalidateAllTaskActivity(queryClient: QueryClient) {
    void queryClient.invalidateQueries({
        queryKey: [...taskKeys.all, "activity"],
    });
}

export function useInvalidateTaskActivity() {
    const queryClient = useQueryClient();

    return (taskId: string) => {
        void queryClient.invalidateQueries({ queryKey: activityKey(taskId) });
    };
}

export function useTaskActivity(taskId: string | undefined, enabled: boolean) {
    const guest = isGuest();

    return useQuery({
        enabled: Boolean(taskId) && enabled,
        queryFn: async () => {
            if (guest) {
                return fetchGuestTaskActivity(taskId!);
            }
            const { data, error } = await fetchTaskActivity(taskId!);
            if (error) throw error;
            return data ?? [];
        },
        queryKey: activityKey(taskId!),
    });
}
