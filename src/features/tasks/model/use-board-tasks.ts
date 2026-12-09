import type {
    RealtimeChannel,
    RealtimePostgresChangesPayload,
} from "@supabase/supabase-js";

import {
    type QueryClient,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type {
    BoardTasksCache,
    EpicColor,
    Task,
    TaskEstimate,
    TaskLinkKind,
    TaskPriority,
    TaskPullRequest,
    TaskStatus,
    TaskType,
} from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { TaskTreeMove } from "@/features/tasks/api/tasks-provider";

import { taskKeys, taskMoveMutationKey } from "@/entities/task";
import {
    boardColumnsQuery,
    boardKeys,
    resolveBoardsProvider,
} from "@/features/boards";
import { isGuest } from "@/features/guest-mode";
import { notificationsKeys } from "@/features/notifications";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import {
    fetchChangedTasks,
    type TaskRecordPatch,
} from "@/features/tasks/api/tasks-api";
import {
    EPIC_RULE_TOAST_KEY,
    epicRefusalFromError,
} from "@/features/tasks/lib/epic-rules";
import { moveTasksToColumnInMemory } from "@/features/tasks/lib/move-task-to-column-in-memory";
import { remapTaskStatusForBoard } from "@/features/tasks/lib/remap-task-status-for-board";
import {
    reorderTasksInMemory,
    type TaskMoveUpdate,
} from "@/features/tasks/lib/reorder-tasks-in-memory";
import {
    type BulkOutcome,
    runEachSettled,
    runEachSettledChildrenFirst,
} from "@/features/tasks/lib/run-each-settled";
import {
    applyGitLinkDetails,
    type GitLinkTarget,
} from "@/features/tasks/lib/task-git-links";
import {
    assertParentArchiveLegal,
    assertParentDeleteLegal,
    PARENT_GATE_TOAST_KEY,
    parentDeleteRefusalError,
    parentGateRefusalFromError,
    type ParentGateTask,
    subtasksOf,
    TASK_DONE_ERROR,
    taskDoneRefusal,
    taskDoneRefusalFromError,
    type TaskLinkEdge,
} from "@/features/tasks/lib/task-structure";
import { toastTaskDoneRefusal } from "@/features/tasks/lib/toast-task-done-refusal";
import {
    getBoardSnapshot,
    invalidateBoardWorkspace,
    invalidateTasksSlice,
    setTasksCache,
} from "@/features/tasks/model/board-query-cache";
import {
    editTasksOptimistically,
    type TasksCacheRollback,
} from "@/features/tasks/model/optimistic-tasks-edit";
import {
    applyTaskMoves,
    startTaskDragGesture,
    type TaskDragGesture,
} from "@/features/tasks/model/task-drag-gesture";
import { useTaskSprintsPort } from "@/features/tasks/model/task-sprints-port";
import {
    applyTaskRealtimeChanges,
    showCreatedTask,
    type TaskRealtimeChange,
    taskRealtimeChange,
} from "@/features/tasks/model/tasks-realtime-changes";
import {
    createTasksRealtimeInvalidationController,
    type TasksRealtimeInvalidationController,
} from "@/features/tasks/model/tasks-realtime-invalidation";
import { activityKey } from "@/features/tasks/model/use-task-activity";
import { editTaskDescriptionOptimistically } from "@/features/tasks/model/use-task-details";
import { catchUpAfterReconnect } from "@/shared/api/realtime-catch-up";
import { supabase } from "@/shared/api/supabase";
import { toQueryLoad } from "@/shared/lib/query-load-view";

/** Ref-count Realtime channels so multiple mounts share one `tasks` subscription. */
const taskChannels = new Map<
    string,
    { channel: RealtimeChannel; subscribers: number }
>();

/** One coalescing invalidation controller per Project (shared with the channel). */
const taskInvalidationControllers = new Map<
    string,
    TasksRealtimeInvalidationController<TaskRealtimeChange>
>();

type TaskDetailsUpdate = Partial<
    Omit<
        Task,
        | "assignee"
        | "author"
        | "branchName"
        | "deadline"
        | "description"
        | "epicColor"
        | "epicId"
        | "estimate"
        | "id"
        | "labelIds"
        | "linkedCommitSha"
        | "parentEpicId"
        | "pr"
        | "priority"
        | "status"
    >
> & {
    /** Pass `null` to clear assignee or author. */
    assignee?: null | Task["assignee"];
    author?: null | Task["author"];
    /** Pass `null` to clear a linked branch. */
    branchName?: null | string;
    /** Pass `null` to clear the deadline. */
    deadline?: null | string;
    /** Pass `null` to clear the description. */
    description?: null | string;
    /** Epics only; `null` resets to the default colour. */
    epicColor?: EpicColor | null;
    /** Root non-Epic Tasks only; `null` removes the Task from its Epic. */
    epicId?: null | string;
    /** Pass `null` to clear estimate (unestimated). Manager+ only. */
    estimate?: null | TaskEstimate;
    /**
     * Git link whose `branchName` / `pr` change (ADR 0036). A new link id
     * adds a Git link. Optional while the Project holds exactly one
     * Repository and the Task at most one Git link in it.
     */
    gitLink?: GitLinkTarget;
    /** Pass `null` (or `[]`) to clear all labels. */
    labelIds?: null | string[];
    /** Pass `null` to clear a manually linked commit SHA. */
    linkedCommitSha?: null | string;
    /** Pass `null` to clear a linked pull request. */
    pr?: null | TaskPullRequest;
    /** Pass `null` to clear priority (“None”). */
    priority?: null | TaskPriority;
};

/**
 * Board Tasks only — columns and Labels come from `@/features/boards` /
 * `@/features/labels`. Composition lives in the board page / kanban widget.
 */
export function useBoardTasks(projectId: string, boardId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const dragGestureReference = useRef<TaskDragGesture | undefined>(undefined);
    const dragDoneRefusalToasted = useRef(false);
    const guest = isGuest();
    const tasksProvider = resolveTasksProvider(guest);
    const boardsProvider = resolveBoardsProvider(guest);
    const sprintsPort = useTaskSprintsPort();

    const tasksQuery = useQuery({
        enabled: Boolean(projectId && boardId),
        queryFn: () => tasksProvider.fetchBoardTasks(boardId),
        queryKey: taskKeys.board(projectId, boardId),
    });

    // Leaving the Board mid-drag: take the drag back and end its refresh hold.
    useEffect(
        () => () => {
            dragGestureReference.current?.cancel();
            dragGestureReference.current = undefined;
        },
        [boardId, projectId]
    );

    useEffect(() => {
        if (!projectId || guest) return;

        return subscribeTasksChannel(projectId, queryClient);
    }, [guest, projectId, queryClient]);

    const moveTaskMutation = useMutation({
        mutationFn: async ({
            updates,
        }: {
            rollback: TasksCacheRollback;
            updates: TaskMoveUpdate[];
        }) => {
            // Activity + Notifications: database trigger (ADR 0039).
            await tasksProvider.persistTaskMoves(boardId, updates);
        },
        mutationKey: taskMoveMutationKey(projectId),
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
                    : "Failed to move task"
            );
        },
        onSettled: (_data, _error, variables) => {
            variables.rollback.settle();
            invalidateTaskActivity(queryClient);
            // Guest has no Realtime — invalidate immediately.
            // Authenticated: coalesce with Realtime echo so drop animation
            // is not followed by a second sortable layout pass.
            if (guest) {
                requestTasksRefresh(queryClient, projectId);
                return;
            }
            const controller = taskInvalidationControllers.get(projectId);
            if (controller) {
                controller.onMoveSettled();
                return;
            }
            requestTasksRefresh(queryClient, projectId);
        },
    });

    const updateTaskDetailsMutation = useMutation({
        mutationFn: async ({
            details,
            id,
        }: {
            details: TaskDetailsUpdate;
            id: string;
            rollback: TasksCacheRollback;
        }) => {
            const patch: TaskRecordPatch = {};
            if (details.title !== undefined) patch.title = details.title;
            if (details.description !== undefined) {
                patch.description = details.description ?? null;
            }
            if (details.priority !== undefined) {
                patch.priority = details.priority ?? null;
            }
            if (details.estimate !== undefined) {
                patch.estimate = details.estimate ?? null;
            }
            if (details.deadline !== undefined) {
                patch.deadline = details.deadline ?? null;
            }
            if (details.branchName !== undefined) {
                patch.branch_name = details.branchName ?? null;
            }
            if (details.linkedCommitSha !== undefined) {
                patch.linked_commit_sha = details.linkedCommitSha ?? null;
            }
            if (details.pr !== undefined) {
                if (details.pr === null) {
                    patch.pr_number = null;
                    patch.pr_state = null;
                    patch.pr_url = null;
                } else {
                    patch.pr_number = details.pr.number;
                    patch.pr_state = details.pr.state;
                    patch.pr_url = details.pr.url;
                }
            }
            if (
                details.gitLink !== undefined &&
                (details.branchName !== undefined || details.pr !== undefined)
            ) {
                patch.git_link_id = details.gitLink.linkId;
                patch.repository_id = details.gitLink.repositoryId;
            }
            if (details.type !== undefined) {
                patch.task_type = details.type;
            }
            if (details.epicId !== undefined) {
                patch.epic_id = details.epicId ?? null;
            }
            if (details.epicColor !== undefined) {
                patch.epic_color = details.epicColor ?? null;
            }
            if (details.assignee !== undefined) {
                patch.assignee_id = details.assignee?.id ?? null;
            }
            if (details.author !== undefined) {
                patch.author_id = details.author?.id ?? null;
            }

            // Activity + Notifications (Mentions included): database
            // triggers (ADR 0039).
            await tasksProvider.updateTaskDetails(
                id,
                patch,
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
            invalidateTaskActivity(queryClient);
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
            invalidateTaskActivity(queryClient);
        },
    });

    const moveTaskToBoardMutation = useMutation({
        mutationFn: (move: TaskTreeMove & { sourceBoardId: string }) =>
            // One transaction: a refused step moves nothing (#444 CL-4).
            tasksProvider.moveTaskTreeToBoard(move),
        onSettled: (_data, _error, variables) => {
            // Both Boards (every Board's Tasks query of the Project), their
            // columns and the Board list; on failure too, so nothing stale
            // stays on screen.
            invalidateBoardWorkspace(queryClient, projectId);
            invalidateTaskActivity(queryClient);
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
            if (guest || !taskInvalidationControllers.has(projectId)) {
                requestTasksRefresh(queryClient, projectId);
            } else {
                showCreatedTask(queryClient, projectId, withLabels);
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
                queryKey: activityKey(task.id),
            });
            void queryClient.invalidateQueries({
                queryKey: activityKey(variables.targetTaskId),
            });
        },
    });

    const deleteTaskLinkMutation = useMutation({
        mutationFn: (linkId: string) =>
            tasksProvider.deleteTaskLinkRecord(linkId),
        onSuccess: () => {
            requestTasksRefresh(queryClient, projectId);
            void queryClient.invalidateQueries({
                queryKey: [...taskKeys.all, "activity"],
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
            rollback: TasksCacheRollback;
            taskId: string;
        }) => tasksProvider.deleteTaskRecord(taskId),
        onError: (_error, variables) => {
            // onSettled refreshes the archive, failed or not.
            variables.rollback();
        },
        onSettled: (_data, _error, variables) => {
            variables.rollback.settle();
            if (variables.bulk) return;
            refreshAfterDelete();
        },
    });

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

    const tasks = tasksQuery.data?.tasks ?? [];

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
     * Hide a Task about to be deleted, from the Board and the archive, as its
     * own edit, so a failed delete brings back only that Task.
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

    const deleteTask = async (taskId: string) => {
        const gates = collectParentGateTasks(queryClient, projectId, boardId);
        assertParentDeleteLegal(taskId, gates);
        const rollback = hideTaskForDelete(taskId);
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

    /**
     * Restore each Task, going on past one that fails (#453 CL-7): the
     * outcome says which were restored and which were not.
     */
    const restoreTasks = (taskIds: string[]): Promise<BulkOutcome> =>
        runEachSettled([...new Set(taskIds.filter(Boolean))], (taskId) =>
            restoreTaskMutation.mutateAsync(taskId)
        );

    /**
     * The drag under way, started on first use: cancels the Board's fetch and
     * holds Realtime refreshes until the drop or cancel (#424).
     */
    const ensureDragGesture = () => {
        dragGestureReference.current ??= startTaskDragGesture(
            queryClient,
            projectId,
            boardId,
            {
                holdRefresh: () =>
                    taskInvalidationControllers.get(projectId)?.holdForDrag() ??
                    (() => {}),
            }
        );
        return dragGestureReference.current;
    };

    /**
     * The drop: save the drag's own moves. The database logs each column
     * change (ADR 0039), so only the dragged Tasks change status.
     */
    const commitDragGesture = () => {
        const gesture = dragGestureReference.current;
        dragGestureReference.current = undefined;
        gesture?.drop((drop) => moveTaskMutation.mutate(drop));
    };

    /**
     * Show a Board move. A drag preview step (`persist: false`) only shows it
     * as part of the drag; a persisted step shows it optimistically and writes
     * it (with a drag under way: as that drag's drop), rolling back only this
     * move if the write fails.
     */
    const applyMoveResult = (
        result: { tasks: Task[]; updates: TaskMoveUpdate[] },
        persist: boolean
    ) => {
        if (!persist || dragGestureReference.current) {
            ensureDragGesture().preview(result);
            if (persist) commitDragGesture();
            return;
        }

        const rollback = editTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            (current) => applyTaskMoves(current, result)
        );
        moveTaskMutation.mutate({ rollback, updates: result.updates });
    };

    const moveTasksToColumn = (
        activeIds: readonly string[],
        overId: string,
        options?: { displayedTaskIds?: ReadonlySet<string>; persist?: boolean }
    ) => {
        const persist = options?.persist ?? true;
        const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
        if (!snapshot) return;

        const result = moveTasksToColumnInMemory(
            snapshot.tasks,
            snapshot.columns,
            activeIds,
            overId,
            options?.displayedTaskIds
        );
        if (!result) return;

        const doneColumnIds = doneColumnIdSet(snapshot.columns);
        if (doneColumnIds.size > 0) {
            const gates = collectParentGateTasks(
                queryClient,
                projectId,
                boardId
            );
            for (const activeId of activeIds) {
                const previous = snapshot.tasks.find(
                    (task) => task.id === activeId
                );
                const next = result.tasks.find((task) => task.id === activeId);
                if (
                    !previous ||
                    !next ||
                    previous.status === next.status ||
                    !doneColumnIds.has(next.status)
                ) {
                    continue;
                }
                const reason = taskDoneRefusal(
                    activeId,
                    gates,
                    collectTaskLinkEdges(queryClient, projectId, boardId)
                );
                if (reason) {
                    if (persist || !dragDoneRefusalToasted.current) {
                        dragDoneRefusalToasted.current = true;
                        toastTaskDoneRefusal(t, reason);
                    }
                    return;
                }
            }
        }

        dragDoneRefusalToasted.current = false;
        applyMoveResult(result, persist);
    };

    const load = toQueryLoad(tasksQuery);

    return {
        archiveTask: async (taskId: string) => {
            await archiveTasks([taskId]);
        },
        archiveTasks,
        /**
         * Start a drag of Tasks on the Board: cancel the Board's fetch and hold
         * Realtime refreshes until `commitTaskDragGesture` or
         * `rollbackTaskDragGesture`, so the preview is not overwritten (#424).
         */
        beginTaskDragGesture: () => {
            ensureDragGesture();
        },
        boardId,
        clearTaskParent: (taskId: string) =>
            clearTaskParentMutation.mutateAsync(taskId),
        /**
         * The drop: save the drag's own moves still showing (dragged Tasks
         * and the positions it renumbered; never another Task's status).
         * Saves nothing when no preview ran. Ends the refresh hold.
         */
        commitTaskDragGesture: () => {
            // Always clear: Done-refusal during dragOver sets this flag but
            // shows no preview, so a no-op commit must still unlock toasts
            // for the next gesture.
            dragDoneRefusalToasted.current = false;
            commitDragGesture();
        },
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
        deleteTask,
        deleteTaskLink: (linkId: string) =>
            deleteTaskLinkMutation.mutateAsync(linkId),
        deleteTasks,
        error: tasksQuery.error ?? null,
        isLoading: tasksQuery.isLoading,
        /** The Tasks request for `resolveQueryLoadView` (`@/shared/lib/query-load-view`). */
        load,
        moveTasksToColumn,
        moveTaskToColumn: (
            activeId: string,
            overId: string,
            options?: { persist?: boolean }
        ) => {
            moveTasksToColumn([activeId], overId, options);
        },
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
            const targetColumnsQuery = boardColumnsQuery(
                boardsProvider,
                projectId,
                targetBoardId
            );
            let targetColumns = queryClient.getQueryData(
                targetColumnsQuery.queryKey
            );
            // Cached columns are used even when stale; missing or empty ones
            // are always loaded, whatever the default `staleTime`.
            if (!targetColumns || targetColumns.length === 0) {
                targetColumns = await queryClient.fetchQuery({
                    ...targetColumnsQuery,
                    staleTime: 0,
                });
            }
            if (targetColumns.length === 0) {
                throw new Error("Target board has no columns");
            }

            queryClient.setQueryData(
                targetColumnsQuery.queryKey,
                targetColumns
            );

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
                    !targetColumns!.some(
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
                                  targetColumns!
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
        projectId,
        /** Retry after a load error. */
        refetch: () => tasksQuery.refetch(),
        reorderTaskWithin: (
            activeId: string,
            overId: string,
            options?: {
                persist?: boolean;
                visibleColumnTaskIds?: readonly string[];
            }
        ) => {
            const persist = options?.persist ?? true;
            const cache = queryClient.getQueryData<BoardTasksCache>(
                taskKeys.board(projectId, boardId)
            );
            if (!cache) return;

            const result = reorderTasksInMemory(
                cache.tasks,
                activeId,
                overId,
                options?.visibleColumnTaskIds
            );
            if (!result) return;

            // Position-only reorders are intentionally not logged (SPEC).
            applyMoveResult(result, persist);
        },
        restoreTask: async (taskId: string) => {
            await restoreTaskMutation.mutateAsync(taskId);
        },
        restoreTasks,
        /**
         * Cancel the drag: take back only its own moves (a change that landed
         * during it stays), end the refresh hold, then fetch the Board again.
         */
        rollbackTaskDragGesture: () => {
            const gesture = dragGestureReference.current;
            dragGestureReference.current = undefined;
            dragDoneRefusalToasted.current = false;
            if (!gesture?.cancel()) return;
            // Realtime events held during the drag, and the order of Tasks
            // when only part of the drag could be taken back.
            requestTasksRefresh(queryClient, projectId);
        },
        setTaskParent: (childId: string, parentId: string) =>
            setTaskParentMutation.mutateAsync({ childId, parentId }),
        tasks,
        /** True once board tasks have been fetched (including an empty list). */
        tasksReady: load.hasData,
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
                    tasks: current.tasks.map((task) => {
                        if (task.id !== id) return task;
                        const {
                            assignee: nextAssignee,
                            author: nextAuthor,
                            branchName: nextBranch,
                            deadline: nextDeadline,
                            epicColor: nextEpicColor,
                            epicId: nextEpicId,
                            estimate: nextEstimate,
                            gitLink: nextGitLink,
                            labelIds: nextLabelIds,
                            linkedCommitSha: nextLinkedCommit,
                            pr: nextPr,
                            priority: nextPriority,
                            ...rest
                        } = listDetails;
                        // Mirror the server's silent clears (assert_task_epic_rules).
                        const nextType = rest.type ?? task.type;
                        const epicFields =
                            nextType === "epic"
                                ? {
                                      epicColor:
                                          nextEpicColor === undefined
                                              ? task.epicColor
                                              : (nextEpicColor ?? undefined),
                                      epicId: undefined,
                                      estimate: undefined,
                                  }
                                : {
                                      epicColor: undefined,
                                      epicId:
                                          nextEpicId === undefined
                                              ? task.epicId
                                              : (nextEpicId ?? undefined),
                                  };
                        return {
                            ...task,
                            ...rest,
                            ...epicFields,
                            ...(nextAssignee === undefined
                                ? {}
                                : { assignee: nextAssignee ?? undefined }),
                            ...(nextAuthor === undefined
                                ? {}
                                : { author: nextAuthor ?? undefined }),
                            ...applyGitLinkDetails(task, nextGitLink, {
                                branchName: nextBranch,
                                pr: nextPr,
                            }),
                            ...(nextLinkedCommit === undefined
                                ? {}
                                : {
                                      linkedCommitSha:
                                          nextLinkedCommit ?? undefined,
                                  }),
                            ...(nextDeadline === undefined
                                ? {}
                                : { deadline: nextDeadline ?? undefined }),
                            ...(nextEstimate === undefined
                                ? {}
                                : { estimate: nextEstimate ?? undefined }),
                            ...(nextLabelIds === undefined
                                ? {}
                                : {
                                      labelIds:
                                          nextLabelIds &&
                                          nextLabelIds.length > 0
                                              ? nextLabelIds
                                              : undefined,
                                  }),
                            ...(nextPriority === undefined
                                ? {}
                                : { priority: nextPriority ?? undefined }),
                            ...(nextType === "epic"
                                ? { estimate: undefined }
                                : {}),
                        };
                    }),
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

function collectCachedTasks(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): Map<string, Task> {
    const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
    const projectTasks =
        queryClient.getQueryData<Task[]>(taskKeys.project(projectId, true)) ??
        queryClient.getQueryData<Task[]>(taskKeys.project(projectId, false)) ??
        [];
    const archived =
        queryClient.getQueryData<Task[]>(
            taskKeys.archived(projectId, boardId)
        ) ?? [];

    const byId = new Map<string, Task>();
    for (const task of [
        ...(snapshot?.tasks ?? []),
        ...projectTasks,
        ...archived,
    ]) {
        byId.set(task.id, task);
    }
    return byId;
}

function collectDoneColumnIds(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): Set<string> {
    const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
    const doneIds = new Set<string>();
    for (const column of snapshot?.columns ?? []) {
        if (column.isDone) doneIds.add(column.id);
    }
    for (const [, columns] of queryClient.getQueriesData<BoardColumn[]>({
        queryKey: [...boardKeys.all, "columns", projectId],
    })) {
        for (const column of columns ?? []) {
            if (column.isDone) doneIds.add(column.id);
        }
    }
    return doneIds;
}

function collectParentGateTasks(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): ParentGateTask[] {
    return [
        ...collectCachedTasks(queryClient, projectId, boardId).values(),
    ].map((task) => ({
        archivedAt: task.archivedAt,
        id: task.id,
        isDone: collectDoneColumnIds(queryClient, projectId, boardId).has(
            task.status
        ),
        parentId: task.parentId,
    }));
}

function collectTaskLinkEdges(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): TaskLinkEdge[] {
    const edges: TaskLinkEdge[] = [];
    const seen = new Set<string>();
    for (const task of collectCachedTasks(
        queryClient,
        projectId,
        boardId
    ).values()) {
        // Lists carry each Task's open blockers, not its Task Links (#426).
        for (const sourceId of task.blockerIds ?? []) {
            const targetId = task.id;
            const key = `${sourceId}:${targetId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            edges.push({ kind: "blocks", sourceId, targetId });
        }
    }
    return edges;
}

function doneColumnIdSet(columns: BoardColumn[]): Set<string> {
    return new Set(
        columns.filter((column) => column.isDone).map((column) => column.id)
    );
}

function ensureTasksInvalidationController(
    projectId: string,
    queryClient: QueryClient
): TasksRealtimeInvalidationController<TaskRealtimeChange> {
    const existing = taskInvalidationControllers.get(projectId);
    if (existing) return existing;

    const controller =
        createTasksRealtimeInvalidationController<TaskRealtimeChange>({
            applyChanges: (changes, signal) =>
                applyTaskRealtimeChanges(queryClient, projectId, changes, {
                    fetchChangedTasks,
                    signal,
                }),
            invalidate: () => invalidateTasksSlice(queryClient, projectId),
            pendingMoveCount: () =>
                queryClient.isMutating({
                    mutationKey: taskMoveMutationKey(projectId),
                }),
        });
    taskInvalidationControllers.set(projectId, controller);
    return controller;
}

/**
 * Hide Tasks from the Board at once (archive, delete); the rollback brings
 * back only these Tasks, in their places.
 */
function hideTasksOptimistically(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    taskIds: readonly string[]
): TasksCacheRollback {
    const idSet = new Set(taskIds);
    return editTasksOptimistically(
        queryClient,
        projectId,
        boardId,
        (current) => ({
            taskPositions: new Map(
                [...current.taskPositions].filter(([id]) => !idSet.has(id))
            ),
            tasks: current.tasks.filter((task) => !idSet.has(task.id)),
        })
    );
}

/** The drawer's Activity feeds: the database wrote their rows with the write. */
function invalidateTaskActivity(queryClient: QueryClient) {
    void queryClient.invalidateQueries({
        queryKey: [...taskKeys.all, "activity"],
    });
}

function releaseTasksChannel(projectId: string) {
    const entry = taskChannels.get(projectId);
    if (!entry) return;

    entry.subscribers -= 1;
    if (entry.subscribers > 0) return;

    taskChannels.delete(projectId);
    void supabase.removeChannel(entry.channel);

    const controller = taskInvalidationControllers.get(projectId);
    if (controller) {
        controller.dispose();
        taskInvalidationControllers.delete(projectId);
    }
}

/**
 * Hand one Realtime event to the controller as the row it changed (#427), so
 * it patches that row instead of refetching the Project's Boards.
 */
function requestRealtimeChange(
    controller: TasksRealtimeInvalidationController<TaskRealtimeChange>,
    table: "task_git_links" | "tasks",
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>
) {
    const change = taskRealtimeChange(table, payload);
    if (change) {
        controller.requestChanges([change]);
        return;
    }
    // A DELETE without its key: nothing to patch by, so refetch it all.
    controller.requestInvalidation();
}

/**
 * Refresh the Tasks slice after a local write. Goes through the Project's
 * Realtime controller when one is live, so the write and its Realtime echo
 * cost one board refetch; Guest (no Realtime) refetches at once.
 */
function requestTasksRefresh(queryClient: QueryClient, projectId: string) {
    const controller = taskInvalidationControllers.get(projectId);
    if (controller) {
        controller.requestInvalidation();
        return;
    }
    void invalidateTasksSlice(queryClient, projectId);
}

function subscribeTasksChannel(
    projectId: string,
    queryClient: QueryClient
): () => void {
    const existing = taskChannels.get(projectId);
    if (existing) {
        existing.subscribers += 1;
        return () => releaseTasksChannel(projectId);
    }

    const controller = ensureTasksInvalidationController(
        projectId,
        queryClient
    );

    const channel = supabase
        // Unique topic: `supabase.channel(name)` reuses an existing channel, and
        // `.on()` after `subscribe()` throws. Ref-counting + a fresh name avoids both.
        .channel(`tasks:${projectId}:${crypto.randomUUID()}`)
        .on(
            "postgres_changes",
            {
                event: "*",
                filter: `project_id=eq.${projectId}`,
                schema: "public",
                table: "tasks",
            },
            (payload) => {
                requestRealtimeChange(controller, "tasks", payload);
            }
        )
        .on(
            "postgres_changes",
            {
                event: "*",
                filter: `project_id=eq.${projectId}`,
                schema: "public",
                table: "task_git_links",
            },
            (payload) => {
                requestRealtimeChange(controller, "task_git_links", payload);
            }
        )
        // Changes missed while the channel was down have no rows to patch
        // by: refetch the Project's Boards, as a keyless DELETE does.
        .subscribe(
            catchUpAfterReconnect(() => {
                controller.requestInvalidation();
            })
        );

    taskChannels.set(projectId, { channel, subscribers: 1 });
    return () => releaseTasksChannel(projectId);
}
