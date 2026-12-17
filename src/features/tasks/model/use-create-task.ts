import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type {
    EpicColor,
    TaskPriority,
    TaskStatus,
    TaskType,
} from "@/entities/task";

import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { setTasksCache } from "@/features/tasks/model/board-query-cache";
import { showCreatedTask } from "@/features/tasks/model/tasks-realtime-changes";
import {
    isTasksRealtimeLive,
    requestTasksRefresh,
} from "@/features/tasks/model/tasks-realtime-channel";

/** Create a Task on a Board. */
export function useCreateTask(projectId: string, boardId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    const createTaskMutation = useMutation({
        mutationFn: async ({
            assigneeId,
            epicColor,
            epicId,
            labelIds,
            priority,
            sprintId,
            status,
            taskType,
            title,
        }: {
            assigneeId?: null | string;
            epicColor?: EpicColor;
            epicId?: string;
            labelIds?: string[];
            priority?: null | TaskPriority;
            sprintId?: string;
            status: TaskStatus;
            taskType?: TaskType;
            title: string;
        }) => {
            const task = await tasksProvider.createTaskRecord(
                projectId,
                boardId,
                status,
                title,
                taskType,
                sprintId,
                {
                    ...(assigneeId === undefined ? {} : { assigneeId }),
                    ...(epicColor === undefined ? {} : { epicColor }),
                    ...(epicId === undefined ? {} : { epicId }),
                    ...(priority === undefined ? {} : { priority }),
                }
            );
            return { labelIds, task };
        },
        onSuccess: ({ labelIds, task }) => {
            const withLabels =
                labelIds && labelIds.length > 0
                    ? { ...task, labelIds: [...labelIds] }
                    : task;
            setTasksCache(queryClient, projectId, boardId, (current) => ({
                taskPositions: new Map([
                    ...current.taskPositions,
                    [
                        withLabels.id,
                        current.taskPositions.get(withLabels.id) ?? 0,
                    ],
                ]),
                // The Realtime echo may have read it in already (#427).
                tasks: current.tasks.some((item) => item.id === withLabels.id)
                    ? current.tasks.map((item) =>
                          item.id === withLabels.id ? withLabels : item
                      )
                    : [...current.tasks, withLabels],
            }));
            // With Realtime live, the new Task's echo places it and costs no
            // request: no refetch of the slice (#427). Guest refetches.
            if (isTasksRealtimeLive(projectId)) {
                showCreatedTask(queryClient, projectId, withLabels);
            } else {
                requestTasksRefresh(queryClient, projectId);
            }

            if (labelIds && labelIds.length > 0) {
                void tasksProvider
                    .updateTaskDetails(withLabels.id, {}, labelIds)
                    .catch(() => {
                        toast.error(t("tasks.labelsApplyFailed"));
                    });
            }
        },
    });

    return {
        createTask: async (
            status: TaskStatus,
            title: string,
            options?: {
                assigneeId?: null | string;
                epicColor?: EpicColor;
                epicId?: string;
                labelIds?: string[];
                priority?: null | TaskPriority;
                sprintId?: string;
                taskType?: TaskType;
            }
        ) => {
            const { task } = await createTaskMutation.mutateAsync({
                assigneeId: options?.assigneeId,
                epicColor: options?.epicColor,
                epicId: options?.epicId,
                labelIds: options?.labelIds,
                priority: options?.priority,
                sprintId: options?.sprintId,
                status,
                taskType: options?.taskType,
                title,
            });
            return task;
        },
    };
}
