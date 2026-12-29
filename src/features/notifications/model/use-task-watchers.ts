import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isGuest } from "@/features/guest-mode";
import { resolveNotificationsProvider } from "@/features/notifications/api/resolve-notifications-provider";
import { notificationsKeys } from "@/features/notifications/model/query-keys";
import { INBOX_STALE_TIME_MS } from "@/shared/api/stale-times";

/** Add another Member as Watcher (Role-gated; a Guest only their own). */
export function useAddTaskWatcher(input: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const provider = resolveNotificationsProvider(isGuest());
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (userId: string) => {
            await provider.addTaskWatch({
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

/** Remove another Member's Watch (Role-gated; a Guest only their own). */
export function useRemoveTaskWatcher(input: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const provider = resolveNotificationsProvider(isGuest());
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (userId: string) => {
            await provider.removeTaskWatch({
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
    const provider = resolveNotificationsProvider(isGuest());

    return useQuery({
        enabled: Boolean(input.taskId && input.projectId),
        gcTime: 5 * 60 * 1000,
        queryFn: () => provider.fetchTaskWatchers(input),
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
    const provider = resolveNotificationsProvider(isGuest());
    const watchersKey = notificationsKeys.taskWatchers({
        projectId: input.projectId,
        taskId: input.taskId,
    });

    return useMutation({
        mutationFn: async (isWatching: boolean) => {
            await (isWatching
                ? provider.removeTaskWatch({ taskId: input.taskId })
                : provider.addTaskWatch({
                      projectId: input.projectId,
                      taskId: input.taskId,
                  }));
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: watchersKey });
        },
    });
}
