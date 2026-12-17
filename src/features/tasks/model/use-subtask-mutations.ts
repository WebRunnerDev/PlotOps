import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { BoardTasksCache, TaskType } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { setTasksCache } from "@/features/tasks/model/board-query-cache";
import { requestTasksRefresh } from "@/features/tasks/model/tasks-realtime-channel";
import { activityKey } from "@/features/tasks/model/use-task-activity";

/** Create Subtasks; set or clear a Task's Parent Task. */
export function useSubtaskMutations(projectId: string, boardId: string) {
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());

    const createSubtaskMutation = useMutation({
        mutationFn: ({
            parentId,
            sprintId,
            taskType,
            title,
        }: {
            parentId: string;
            sprintId?: string;
            taskType?: TaskType;
            title: string;
        }) =>
            tasksProvider.createSubtaskRecord(
                parentId,
                title,
                taskType,
                sprintId
            ),
        onSuccess: (task) => {
            if (task.boardId === boardId) {
                setTasksCache(queryClient, projectId, boardId, (current) => ({
                    taskPositions: new Map([
                        ...current.taskPositions,
                        [task.id, current.taskPositions.get(task.id) ?? 0],
                    ]),
                    tasks: [...current.tasks, task],
                }));
            }
            requestTasksRefresh(queryClient, projectId);
            if (task.parentId) {
                void queryClient.invalidateQueries({
                    queryKey: activityKey(task.parentId),
                });
            }
            void queryClient.invalidateQueries({
                queryKey: activityKey(task.id),
            });
        },
    });

    const setTaskParentMutation = useMutation({
        mutationFn: ({
            childId,
            parentId,
        }: {
            childId: string;
            parentId: string;
        }) => tasksProvider.setTaskParent(childId, parentId),
        onSuccess: (task, variables) => {
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: activityKey(task.id),
            });
            void queryClient.invalidateQueries({
                queryKey: activityKey(variables.parentId),
            });
        },
    });

    const clearTaskParentMutation = useMutation({
        mutationFn: (taskId: string) => tasksProvider.clearTaskParent(taskId),
        onSuccess: (task, taskId) => {
            const previousParentId = queryClient
                .getQueryData<BoardTasksCache>(
                    taskKeys.board(projectId, boardId)
                )
                ?.tasks.find((item) => item.id === taskId)?.parentId;
            setTasksCache(queryClient, projectId, boardId, (current) => ({
                taskPositions: current.taskPositions,
                tasks: current.tasks.map((item) =>
                    item.id === task.id
                        ? { ...item, parentId: undefined, parentKey: undefined }
                        : item
                ),
            }));
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: activityKey(taskId),
            });
            if (previousParentId) {
                void queryClient.invalidateQueries({
                    queryKey: activityKey(previousParentId),
                });
            }
        },
    });

    return {
        clearTaskParent: (taskId: string) =>
            clearTaskParentMutation.mutateAsync(taskId),
        createSubtask: (
            parentId: string,
            title: string,
            options?: { sprintId?: string; taskType?: TaskType }
        ) =>
            createSubtaskMutation.mutateAsync({
                parentId,
                sprintId: options?.sprintId,
                taskType: options?.taskType,
                title,
            }),
        setTaskParent: (childId: string, parentId: string) =>
            setTaskParentMutation.mutateAsync({ childId, parentId }),
    };
}
