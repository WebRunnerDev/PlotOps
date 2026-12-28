import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isGuest } from "@/features/guest-mode";
import {
    fetchGuestTaskWatchers,
    setGuestTaskWatch,
} from "@/features/notifications/api/guest-task-watchers";
import {
    addTaskWatch,
    fetchTaskWatchers,
    removeTaskWatch,
} from "@/features/notifications/api/notifications-api";
import { notificationsKeys } from "@/features/notifications/model/query-keys";
import { INBOX_STALE_TIME_MS } from "@/shared/api/stale-times";

/** Add another Member as Watcher (Role-gated; Guest self-only at API). */
export function useAddTaskWatcher(input: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (userId: string) => {
            await addTaskWatch({
                projectId: input.projectId,
                taskId: input.taskId,
                userId,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}

/** Remove another Member's Watch (Role-gated; Guest self-only at API). */
export function useRemoveTaskWatcher(input: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (userId: string) => {
            await removeTaskWatch({
                taskId: input.taskId,
                userId,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}

export function useTaskWatchers(input: { projectId: string; taskId: string }) {
    const guest = isGuest();

    return useQuery({
        enabled: Boolean(input.taskId && input.projectId),
        gcTime: 5 * 60 * 1000,
        queryFn: () =>
            guest
                ? fetchGuestTaskWatchers({ taskId: input.taskId })
                : fetchTaskWatchers(input),
        queryKey: notificationsKeys.taskWatchers({
            projectId: input.projectId,
            taskId: input.taskId,
        }),
        staleTime: INBOX_STALE_TIME_MS,
    });
}

export function useToggleTaskWatch(input: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const guest = isGuest();
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (isWatching: boolean) => {
            if (guest) {
                setGuestTaskWatch({
                    taskId: input.taskId,
                    watching: !isWatching,
                });
                return;
            }
            await (isWatching
                ? removeTaskWatch({ taskId: input.taskId })
                : addTaskWatch({
                      projectId: input.projectId,
                      taskId: input.taskId,
                  }));
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}
