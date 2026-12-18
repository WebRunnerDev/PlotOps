import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import {
    type BulkOutcome,
    runEachSettledChildrenFirst,
} from "@/features/tasks/lib/run-each-settled";
import {
    assertParentDeleteLegal,
    parentDeleteRefusalError,
} from "@/features/tasks/lib/task-structure";
import { collectParentGateTasks } from "@/features/tasks/model/board-task-gates";
import {
    hideTasksOptimistically,
    type TasksCacheRollback,
} from "@/features/tasks/model/optimistic-tasks-edit";
import { requestTasksRefresh } from "@/features/tasks/model/tasks-realtime-channel";

/** Delete Tasks, one or many, from the Board and its archive. */
export function useDeleteTasks(projectId: string, boardId: string) {
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    /** After a delete (or a bulk run of them): the Board and the archive. */
    const refreshAfterDelete = () => {
        requestTasksRefresh(queryClient, projectId);
        void queryClient.invalidateQueries({
            queryKey: taskKeys.archived(projectId, boardId),
        });
    };

    const deleteTaskMutation = useMutation({
        mutationFn: ({
            taskId,
        }: {
            /**
             * One delete of a bulk run: the run refreshes the archive and
             * the Board once when it is over, so Tasks it hid up front do
             * not come back from a refetch while the rest are deleted.
             */
            bulk?: boolean;
            /** Undoes the hide made before the request; none: hide once it is done. */
            rollback?: TasksCacheRollback;
            taskId: string;
        }) => tasksProvider.deleteTaskRecord(taskId),
        onError: (_error, variables) => {
            // onSettled refreshes the archive, failed or not.
            variables.rollback?.();
        },
        onSettled: (_data, _error, variables) => {
            variables.rollback?.settle();
            if (variables.bulk) return;
            refreshAfterDelete();
        },
        onSuccess: (_data, variables) => {
            if (!variables.rollback)
                hideTaskForDelete(variables.taskId).settle();
        },
    });

    /**
     * Hide a deleted Task from the Board and the archive, as its own edit:
     * before the request, so a failed delete brings back only that Task, or
     * once the server deleted it (`hideFirst: false`), its rollback settled.
     */
    const hideTaskForDelete = (taskId: string): TasksCacheRollback => {
        const rollback = hideTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            [taskId]
        );
        const archivedKey = taskKeys.archived(projectId, boardId);
        // A fetch in flight (a restore's refresh) read the archive before
        // this hide: cancel it, so it cannot bring the Task back.
        void queryClient.cancelQueries({ exact: true, queryKey: archivedKey });
        void queryClient.setQueryData<Task[]>(
            archivedKey,
            (current) =>
                current?.filter((task) => task.id !== taskId) ?? current
        );
        return rollback;
    };

    /**
     * Delete one Task. It leaves the Board and the archive at once, unless
     * `hideFirst` is false: then only when the server has deleted it. A view
     * that shows the Task (the Task drawer) passes false: hiding it first
     * closes the view, and a refused delete opens it again over its own
     * confirm dialog, which a modal view then hides from screen readers.
     */
    const deleteTask = async (
        taskId: string,
        { hideFirst = true }: { hideFirst?: boolean } = {}
    ) => {
        const gates = collectParentGateTasks(queryClient, projectId, boardId);
        assertParentDeleteLegal(taskId, gates);
        const rollback = hideFirst ? hideTaskForDelete(taskId) : undefined;
        await deleteTaskMutation.mutateAsync({ rollback, taskId });
    };

    /**
     * Delete each Task, Subtasks before their Parent Task, going on past one
     * that fails (#453): the outcome says which were deleted and which were
     * not. A Parent Task the client gate refuses (a Subtask not selected) is
     * not tried nor hidden, and fails with that reason. A failed Task comes
     * back, and so does a Parent Task not tried because its Subtask failed.
     */
    const deleteTasks = async (taskIds: string[]): Promise<BulkOutcome> => {
        const uniqueIds = [...new Set(taskIds.filter(Boolean))];
        if (uniqueIds.length === 0) {
            return { done: [], errors: new Map(), failed: [] };
        }

        const gates = collectParentGateTasks(queryClient, projectId, boardId);
        const concurrentIds = new Set(uniqueIds);
        const refusals = new Map<string, Error>();
        for (const taskId of uniqueIds) {
            const refusal = parentDeleteRefusalError(taskId, gates, {
                concurrentIds,
            });
            if (refusal) refusals.set(taskId, refusal);
        }

        const rollbacks = new Map(
            uniqueIds
                .filter((taskId) => !refusals.has(taskId))
                .map((taskId) => [taskId, hideTaskForDelete(taskId)])
        );
        const { done, errors, failed, skipped } =
            await runEachSettledChildrenFirst(
                uniqueIds,
                gates,
                (taskId) => {
                    const rollback = rollbacks.get(taskId);
                    // Only a refused Task is not hidden, and `refuse` stops
                    // it before this step.
                    if (!rollback) {
                        throw (
                            refusals.get(taskId) ??
                            new Error(
                                `Task ${taskId} was not hidden for delete`
                            )
                        );
                    }
                    return deleteTaskMutation.mutateAsync({
                        bulk: true,
                        rollback,
                        taskId,
                    });
                },
                { refuse: (taskId) => refusals.get(taskId) }
            );
        // Never tried, so no onError brought these back.
        for (const taskId of skipped) rollbacks.get(taskId)?.();
        // Once for the whole run (each delete skipped its own refresh): a
        // failed Task comes back to the archive list.
        refreshAfterDelete();
        return { done, errors, failed };
    };

    return { deleteTask, deleteTasks };
}
