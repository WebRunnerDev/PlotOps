import { useMutation, useQueryClient } from "@tanstack/react-query";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import {
    type BulkOutcome,
    runEachSettled,
} from "@/features/tasks/lib/run-each-settled";
import { assertParentArchiveLegal } from "@/features/tasks/lib/task-structure";
import { collectParentGateTasks } from "@/features/tasks/model/board-task-gates";
import {
    hideTasksOptimistically,
    type TasksCacheRollback,
} from "@/features/tasks/model/optimistic-tasks-edit";
import { requestTasksRefresh } from "@/features/tasks/model/tasks-realtime-channel";
import { activityKey } from "@/features/tasks/model/use-task-activity";

/** Archive a Board's Tasks and restore them, one or many. */
export function useArchiveTasks(projectId: string, boardId: string) {
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    const archiveTaskMutation = useMutation({
        mutationFn: async ({
            taskIds,
        }: {
            rollback: TasksCacheRollback;
            taskIds: string[];
        }) => {
            const { archivedCount } =
                await tasksProvider.archiveTaskRecords(taskIds);
            return { archivedCount, taskIds };
        },
        onError: (_error, variables) => {
            variables.rollback();
            void queryClient.invalidateQueries({
                queryKey: taskKeys.archived(projectId, boardId),
            });
        },
        onSettled: (_data, _error, { rollback, taskIds }) => {
            rollback.settle();
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: taskKeys.archived(projectId, boardId),
            });
            for (const taskId of taskIds) {
                void queryClient.invalidateQueries({
                    queryKey: activityKey(taskId),
                });
            }
        },
    });

    const restoreTaskMutation = useMutation({
        mutationFn: (taskId: string) =>
            tasksProvider.restoreTaskRecord(taskId, boardId),
        onError: () => {
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: taskKeys.archived(projectId, boardId),
            });
        },
        onSettled: (_data, _error, taskId) => {
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: taskKeys.archived(projectId, boardId),
            });
            void queryClient.invalidateQueries({
                queryKey: activityKey(taskId),
            });
        },
    });

    const archiveTasks = async (taskIds: string[]) => {
        const uniqueIds = [...new Set(taskIds.filter(Boolean))];
        if (uniqueIds.length === 0) return { archivedCount: 0 };

        const gates = collectParentGateTasks(queryClient, projectId, boardId);
        const concurrentIds = new Set(uniqueIds);
        for (const taskId of uniqueIds) {
            assertParentArchiveLegal(taskId, gates, { concurrentIds });
        }

        const rollback = hideTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            uniqueIds
        );
        return archiveTaskMutation.mutateAsync({
            rollback,
            taskIds: uniqueIds,
        });
    };

    /**
     * Restore each Task, going on past one that fails (#453 CL-7): the
     * outcome says which were restored and which were not.
     */
    const restoreTasks = (taskIds: string[]): Promise<BulkOutcome> =>
        runEachSettled([...new Set(taskIds.filter(Boolean))], (taskId) =>
            restoreTaskMutation.mutateAsync(taskId)
        );

    return {
        archiveTask: async (taskId: string) => {
            await archiveTasks([taskId]);
        },
        archiveTasks,
        restoreTask: async (taskId: string) => {
            await restoreTaskMutation.mutateAsync(taskId);
        },
        restoreTasks,
    };
}
