import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys, taskMoveMutationKey } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { doneColumnIdSet } from "@/features/tasks/lib/board-completed-visibility";
import { moveTasksToColumnInMemory } from "@/features/tasks/lib/move-task-to-column-in-memory";
import {
    reorderTasksInMemory,
    type TaskMoveUpdate,
} from "@/features/tasks/lib/reorder-tasks-in-memory";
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
import {
    applyTaskMoves,
    startTaskDragGesture,
    type TaskDragGesture,
} from "@/features/tasks/model/task-drag-gesture";
import {
    holdTasksRefreshForDrag,
    refreshTasksAfterMove,
    requestTasksRefresh,
} from "@/features/tasks/model/tasks-realtime-channel";
import { invalidateAllTaskActivity } from "@/features/tasks/model/use-task-activity";

/** Move Tasks on their Board: between columns, within one, and by a drag. */
export function useMoveTasks(projectId: string, boardId: string) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const tasksProvider = resolveTasksProvider(isGuest());
    const dragGestureReference = useRef<TaskDragGesture | undefined>(undefined);
    const dragDoneRefusalToasted = useRef(false);

    // Leaving the Board mid-drag: take the drag back and end its refresh hold.
    // A layout effect, so it runs before `useTasksRealtime` leaves the channel,
    // in whatever order the two hooks are called: otherwise the refresh that
    // waited for the drag would mark the Board stale first, and taking the
    // drag back would mark it fresh again.
    useLayoutEffect(
        () => () => {
            dragGestureReference.current?.cancel();
            dragGestureReference.current = undefined;
        },
        [boardId, projectId]
    );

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
            invalidateAllTaskActivity(queryClient);
            refreshTasksAfterMove(queryClient, projectId);
        },
    });

    /**
     * The drag under way, started on first use: cancels the Board's fetch and
     * holds Realtime refreshes until the drop or cancel (#424).
     */
    const ensureDragGesture = () => {
        dragGestureReference.current ??= startTaskDragGesture(
            queryClient,
            projectId,
            boardId,
            { holdRefresh: () => holdTasksRefreshForDrag(projectId) }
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

    return {
        /**
         * Start a drag of Tasks on the Board: cancel the Board's fetch and hold
         * Realtime refreshes until `commitTaskDragGesture` or
         * `rollbackTaskDragGesture`, so the preview is not overwritten (#424).
         */
        beginTaskDragGesture: () => {
            ensureDragGesture();
        },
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
        moveTasksToColumn,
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
    };
}
