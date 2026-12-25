import {
    type QueryClient,
    useMutation,
    useQueryClient,
} from "@tanstack/react-query";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { BoardTasksCache, Task } from "@/entities/task";
import type {
    ParentGateTask,
    TaskLinkEdge,
} from "@/features/tasks/lib/task-structure";

import { taskKeys, taskMoveMutationKey } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { doneColumnIdSet } from "@/features/tasks/lib/board-completed-visibility";
import { resolveDoneMoves } from "@/features/tasks/lib/done-moves";
import { moveTasksToColumnInMemory } from "@/features/tasks/lib/move-task-to-column-in-memory";
import {
    reorderTasksInMemory,
    type TaskMoveUpdate,
} from "@/features/tasks/lib/reorder-tasks-in-memory";
import { returnTasksInMemory } from "@/features/tasks/lib/return-tasks-in-memory";
import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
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
            await tasksProvider.persistTaskMoves(
                boardId,
                inDoneRulesOrder(queryClient, projectId, boardId, updates)
            );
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

        const move = (ids: readonly string[]) =>
            moveTasksToColumnInMemory(
                snapshot.tasks,
                snapshot.columns,
                ids,
                overId,
                options?.displayedTaskIds
            );
        const wanted = move(activeIds);
        if (!wanted) return;

        // Tasks the Done rules refuse stay; the others still move (BUG-367).
        const statusBefore = new Map(
            snapshot.tasks.map((task) => [task.id, task.status])
        );
        const doneColumnIds = doneColumnIdSet(snapshot.columns);
        const moving = new Set(activeIds);
        const enteringDoneIds = wanted.tasks
            .filter(
                (task) =>
                    moving.has(task.id) &&
                    doneColumnIds.has(task.status) &&
                    statusBefore.get(task.id) !== task.status
            )
            .map((task) => task.id);
        const refusals =
            enteringDoneIds.length > 0
                ? resolveDoneMoves(
                      enteringDoneIds,
                      ...collectDoneRules(queryClient, projectId, boardId)
                  ).refusals
                : undefined;
        if (!refusals?.size) {
            dragDoneRefusalToasted.current = false;
            applyMoveResult(wanted, persist);
            return;
        }

        if (persist || !dragDoneRefusalToasted.current) {
            dragDoneRefusalToasted.current = true;
            for (const reason of new Set(refusals.values())) {
                toastTaskDoneRefusal(t, reason);
            }
        }
        const shown = { tasks: snapshot.tasks, updates: [] };
        const allowed =
            move(activeIds.filter((id) => !refusals.has(id))) ?? shown;
        // Earlier steps may have shown the refused Tasks in a column passed on
        // the way: the drop would save them there.
        const result = returnTasksInMemory(
            allowed,
            new Set(refusals.keys()),
            dragGestureReference.current?.startTasks() ?? snapshot.tasks
        );
        if (result !== shown) applyMoveResult(result, persist);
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

/**
 * What the Done rules read. A blocker the caches do not hold (it is on a Board
 * not loaded here) counts as open: lists carry only open blockers, and one
 * the server refuses would take the whole move back.
 */
function collectDoneRules(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): [ParentGateTask[], TaskLinkEdge[]] {
    const gates = collectParentGateTasks(queryClient, projectId, boardId);
    const links = collectTaskLinkEdges(queryClient, projectId, boardId);
    const cachedIds = new Set(gates.map((task) => task.id));
    const unseenBlockers = links
        .filter((link) => !cachedIds.has(link.sourceId))
        .map((link) => ({ id: link.sourceId, isDone: false }));
    return [[...gates, ...unseenBlockers], links];
}

/**
 * The same moves with those into Done last, each after the ones it waits for:
 * the server checks the Done rules one move at a time, in this order.
 */
function inDoneRulesOrder(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    updates: TaskMoveUpdate[]
): TaskMoveUpdate[] {
    const doneColumnIds = doneColumnIdSet(
        getBoardSnapshot(queryClient, projectId, boardId)?.columns ?? []
    );
    const intoDone = updates.filter(
        (update) => !update.keepStatus && doneColumnIds.has(update.status)
    );
    if (intoDone.length < 2) return updates;

    const { allowedIds } = resolveDoneMoves(
        intoDone.map((update) => update.id),
        ...collectDoneRules(queryClient, projectId, boardId)
    );
    const rank = new Map(allowedIds.map((id, index) => [id, index]));
    return [
        ...updates.filter((update) => !intoDone.includes(update)),
        ...intoDone.toSorted(
            (left, right) =>
                (rank.get(left.id) ?? rank.size) -
                (rank.get(right.id) ?? rank.size)
        ),
    ];
}
