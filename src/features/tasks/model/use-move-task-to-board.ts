import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { TaskStatus } from "@/entities/task";
import type { TaskTreeMove } from "@/features/tasks/api/tasks-provider";

import { boardKeys } from "@/entities/board";
import { boardColumnsQuery, resolveBoardsProvider } from "@/features/boards";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { remapTaskStatusForBoard } from "@/features/tasks/lib/remap-task-status-for-board";
import {
    subtasksOf,
    TASK_DONE_ERROR,
    taskDoneRefusal,
} from "@/features/tasks/lib/task-structure";
import {
    getBoardSnapshot,
    invalidateBoardWorkspace,
    setTasksCache,
} from "@/features/tasks/model/board-query-cache";
import {
    collectCachedTasks,
    collectParentGateTasks,
    collectTaskLinkEdges,
} from "@/features/tasks/model/board-task-gates";
import { useTaskSprintsPort } from "@/features/tasks/model/task-sprints-port";
import { invalidateAllTaskActivity } from "@/features/tasks/model/use-task-activity";

/** Move a Task, with its Subtasks, to another Board of its Project. */
export function useMoveTaskToBoard(projectId: string, boardId: string) {
    const queryClient = useQueryClient();
    const guest = isGuest();
    const tasksProvider = resolveTasksProvider(guest);
    const boardsProvider = resolveBoardsProvider(guest);
    const sprintsPort = useTaskSprintsPort();

    const moveTaskToBoardMutation = useMutation({
        mutationFn: (move: TaskTreeMove & { sourceBoardId: string }) =>
            // One transaction: a refused step moves nothing (#444 CL-4).
            tasksProvider.moveTaskTreeToBoard(move),
        onSettled: (_data, _error, variables) => {
            // Both Boards (every Board's Tasks query of the Project), their
            // columns and the Board list; on failure too, so nothing stale
            // stays on screen.
            invalidateBoardWorkspace(queryClient, projectId);
            invalidateAllTaskActivity(queryClient);
            void queryClient.invalidateQueries({
                queryKey: boardKeys.list(projectId),
            });
            if (variables.targetSprintId) {
                sprintsPort.invalidateBoardSprints(
                    queryClient,
                    projectId,
                    variables.targetBoardId
                );
            }
        },
        onSuccess: (_, variables) => {
            const removedIds = new Set([
                variables.taskId,
                ...variables.subtasks.map((subtask) => subtask.taskId),
            ]);
            setTasksCache(
                queryClient,
                projectId,
                variables.sourceBoardId,
                (current) => ({
                    taskPositions: new Map(
                        [...current.taskPositions].filter(
                            ([id]) => !removedIds.has(id)
                        )
                    ),
                    tasks: current.tasks.filter(
                        (task) => !removedIds.has(task.id)
                    ),
                })
            );
        },
    });

    return {
        moveTaskToOtherBoard: async (
            taskId: string,
            targetBoardId: string,
            targetStatus: TaskStatus,
            targetSprintId?: null | string
        ) => {
            const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
            const task =
                snapshot?.tasks.find((item) => item.id === taskId) ??
                collectCachedTasks(queryClient, projectId, boardId).get(taskId);

            if (!task) {
                throw new Error("Task not found");
            }

            const sourceBoardId = task.boardId;
            if (targetBoardId === sourceBoardId) {
                return;
            }

            const sourceColumns = snapshot?.columns ?? [];
            const targetColumnsKey = boardColumnsQuery(
                boardsProvider,
                projectId,
                targetBoardId
            ).queryKey;
            let targetColumns = queryClient.getQueryData(targetColumnsKey);
            // Missing columns come from the provider itself, not
            // `fetchQuery`: offline its retryer would hold the move until
            // reconnect (see `loadMoveTargetColumns`).
            if (!targetColumns || targetColumns.length === 0) {
                targetColumns =
                    await boardsProvider.fetchBoardColumns(targetBoardId);
            }
            if (!targetColumns || targetColumns.length === 0) {
                throw new Error("Target board has no columns");
            }

            queryClient.setQueryData(targetColumnsKey, targetColumns);

            const parentGateTasks = collectParentGateTasks(
                queryClient,
                projectId,
                sourceBoardId
            );
            const taskLinkEdges = collectTaskLinkEdges(
                queryClient,
                projectId,
                sourceBoardId
            );

            const assertMayEnterDone = (id: string, status: TaskStatus) => {
                if (
                    !targetColumns.some(
                        (column) => column.id === status && column.isDone
                    )
                ) {
                    return;
                }
                const reason = taskDoneRefusal(
                    id,
                    parentGateTasks,
                    taskLinkEdges
                );
                if (reason) {
                    throw new Error(TASK_DONE_ERROR[reason]);
                }
            };

            assertMayEnterDone(taskId, targetStatus);

            const subtasks =
                task.parentId == undefined
                    ? subtasksOf(taskId, snapshot?.tasks ?? []).map(
                          (subtask) => {
                              const remapped = remapTaskStatusForBoard(
                                  subtask.status,
                                  sourceColumns,
                                  targetColumns
                              );
                              assertMayEnterDone(subtask.id, remapped);
                              return {
                                  status: remapped,
                                  taskId: subtask.id,
                              };
                          }
                      )
                    : [];

            await moveTaskToBoardMutation.mutateAsync({
                sourceBoardId,
                subtasks,
                targetBoardId,
                targetSprintId: targetSprintId ?? null,
                targetStatus,
                taskId,
            });
        },
    };
}
