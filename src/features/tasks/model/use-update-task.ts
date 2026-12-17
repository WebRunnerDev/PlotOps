import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { TaskStatus } from "@/entities/task";

import { isGuest } from "@/features/guest-mode";
import { notificationsKeys } from "@/features/notifications";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import {
    EPIC_RULE_TOAST_KEY,
    epicRefusalFromError,
} from "@/features/tasks/lib/epic-rules";
import {
    applyTaskDetailsUpdate,
    taskDetailsRecordPatch,
    type TaskDetailsUpdate,
} from "@/features/tasks/lib/task-details-update";
import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
    taskDoneRefusal,
    taskDoneRefusalFromError,
} from "@/features/tasks/lib/task-structure";
import { toastTaskDoneRefusal } from "@/features/tasks/lib/toast-task-done-refusal";
import { getBoardSnapshot } from "@/features/tasks/model/board-query-cache";
import {
    collectParentGateTasks,
    collectTaskLinkEdges,
} from "@/features/tasks/model/board-task-gates";
import {
    editTasksOptimistically,
    type TasksCacheRollback,
} from "@/features/tasks/model/optimistic-tasks-edit";
import { requestTasksRefresh } from "@/features/tasks/model/tasks-realtime-channel";
import { invalidateAllTaskActivity } from "@/features/tasks/model/use-task-activity";
import { editTaskDescriptionOptimistically } from "@/features/tasks/model/use-task-details";

/** Edit a Task's details or column, shown at once and taken back if refused. */
export function useUpdateTask(projectId: string, boardId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    const updateTaskDetailsMutation = useMutation({
        mutationFn: async ({
            details,
            id,
        }: {
            details: TaskDetailsUpdate;
            id: string;
            rollback: TasksCacheRollback;
        }) => {
            // Activity + Notifications (Mentions included): database
            // triggers (ADR 0039).
            await tasksProvider.updateTaskDetails(
                id,
                taskDetailsRecordPatch(details),
                details.labelIds === undefined
                    ? undefined
                    : (details.labelIds ?? [])
            );
        },
        onError: (error, variables) => {
            variables.rollback();
            const epicReason = epicRefusalFromError(error);
            toast.error(
                epicReason
                    ? t(EPIC_RULE_TOAST_KEY[epicReason])
                    : "Failed to update task"
            );
        },
        onSettled: (_data, _error, variables) => {
            variables.rollback.settle();
            requestTasksRefresh(queryClient, projectId);
            invalidateAllTaskActivity(queryClient);
            // Stake enroll (ADR 0028) mutates task_watchers / Guest sandbox —
            // refresh Watchers UI when Author/Assignee changes.
            if (
                variables.details.assignee !== undefined ||
                variables.details.author !== undefined
            ) {
                void queryClient.invalidateQueries({
                    queryKey: notificationsKeys.taskWatchers({
                        projectId,
                        taskId: variables.id,
                    }),
                });
            }
        },
    });

    const updateTaskStatusMutation = useMutation({
        mutationFn: ({
            id,
            status,
        }: {
            id: string;
            rollback: TasksCacheRollback;
            status: TaskStatus;
        }) => tasksProvider.updateTaskRecord(id, { status }),
        onError: (error, variables) => {
            variables.rollback();
            const reason = parentGateRefusalFromError(error);
            const doneReason = taskDoneRefusalFromError(error);
            if (doneReason) {
                toastTaskDoneRefusal(t, doneReason);
                return;
            }
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : "Failed to update task status"
            );
        },
        onSettled: (_data, _error, variables) => {
            variables.rollback.settle();
            requestTasksRefresh(queryClient, projectId);
            invalidateAllTaskActivity(queryClient);
        },
    });

    return {
        updateTaskDetails: (id: string, details: TaskDetailsUpdate) => {
            // Lists carry no Description (#426): it shows in the drawer's
            // details cache, and a failed write puts it back there too.
            const { description, ...listDetails } = details;
            const rollback = editTasksOptimistically(
                queryClient,
                projectId,
                boardId,
                (current) => ({
                    ...current,
                    tasks: current.tasks.map((task) =>
                        task.id === id
                            ? applyTaskDetailsUpdate(task, listDetails)
                            : task
                    ),
                })
            );
            const restoreDescription =
                description === undefined
                    ? undefined
                    : editTaskDescriptionOptimistically(
                          queryClient,
                          projectId,
                          id,
                          description
                      );
            updateTaskDetailsMutation.mutate({
                details,
                id,
                rollback: restoreDescription
                    ? Object.assign(
                          () => {
                              rollback();
                              void restoreDescription();
                          },
                          { settle: rollback.settle }
                      )
                    : rollback,
            });
        },
        updateTaskStatus: (id: string, status: TaskStatus) => {
            const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
            const previous = snapshot?.tasks.find((task) => task.id === id);
            if (
                snapshot &&
                previous &&
                previous.status !== status &&
                snapshot.columns.some(
                    (column) => column.id === status && column.isDone
                )
            ) {
                const reason = taskDoneRefusal(
                    id,
                    collectParentGateTasks(queryClient, projectId, boardId),
                    collectTaskLinkEdges(queryClient, projectId, boardId)
                );
                if (reason) {
                    toastTaskDoneRefusal(t, reason);
                    return;
                }
            }
            const rollback = editTasksOptimistically(
                queryClient,
                projectId,
                boardId,
                (current) => ({
                    ...current,
                    tasks: current.tasks.map((task) =>
                        task.id === id ? { ...task, status } : task
                    ),
                })
            );
            updateTaskStatusMutation.mutate({ id, rollback, status });
        },
    };
}
