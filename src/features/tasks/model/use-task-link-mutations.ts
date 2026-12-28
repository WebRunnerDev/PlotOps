import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { TaskLinkKind } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { requestTasksRefresh } from "@/features/tasks/model/tasks-realtime-channel";
import { invalidateAllTaskActivity } from "@/features/tasks/model/use-task-activity";

/** Add and remove Task Links between Tasks of a Project. */
export function useTaskLinkMutations(projectId: string) {
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    const createTaskLinkMutation = useMutation({
        mutationFn: ({
            kind,
            sourceTaskId,
            targetTaskId,
        }: {
            kind: TaskLinkKind;
            sourceTaskId: string;
            targetTaskId: string;
        }) =>
            tasksProvider.createTaskLinkRecord(
                sourceTaskId,
                targetTaskId,
                kind
            ),
        onSuccess: (task, variables) => {
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: taskKeys.activity(task.id),
            });
            void queryClient.invalidateQueries({
                queryKey: taskKeys.activity(variables.targetTaskId),
            });
        },
    });

    const deleteTaskLinkMutation = useMutation({
        mutationFn: (linkId: string) =>
            tasksProvider.deleteTaskLinkRecord(linkId),
        onSuccess: () => {
            requestTasksRefresh(queryClient, projectId);
            invalidateAllTaskActivity(queryClient);
        },
    });

    return {
        createTaskLink: (
            sourceTaskId: string,
            targetTaskId: string,
            kind: TaskLinkKind = "relates_to"
        ) =>
            createTaskLinkMutation.mutateAsync({
                kind,
                sourceTaskId,
                targetTaskId,
            }),
        deleteTaskLink: (linkId: string) =>
            deleteTaskLinkMutation.mutateAsync(linkId),
    };
}
