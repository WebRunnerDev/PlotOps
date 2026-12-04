import type { QueryClient } from "@tanstack/react-query";

import type { BoardTasksCache, Task, TaskStatus } from "@/entities/task";
import type { TaskMoveUpdate } from "@/features/tasks/lib/reorder-tasks-in-memory";

import { taskKeys } from "@/entities/task";

import {
    holdOptimisticEdit,
    type TasksCacheRollback,
} from "./optimistic-tasks-edit";

/** The moves a drop saves, with the rollback for a refused write. */
export type TaskDragDrop = {
    rollback: TasksCacheRollback;
    updates: TaskMoveUpdate[];
};

/**
 * One Kanban drag of Tasks on a Board (#424). The drag shows each dragOver
 * step at once and saves only on the drop; meanwhile other changes can land
 * in the same cache (an edit settling, a refetch from elsewhere). The gesture
 * knows which moves are its own, so:
 *
 * - the drop saves only those: the status of each dragged Task and the
 *   positions the drag renumbered, never another Task's status;
 * - cancel and a refused drop take back only those, keeping the rest.
 */
export type TaskDragGesture = {
    /**
     * Take the drag back. Returns whether a preview was showing (the caller
     * may then refresh the Board).
     */
    cancel: () => boolean;
    /**
     * The drop: `save` gets this drag's moves still showing (not called when
     * there are none), then the refresh hold ends.
     */
    drop: (save: (drop: TaskDragDrop) => void) => void;
    /** Show one dragOver step. */
    preview: (step: TaskDragStep) => void;
};

/** One dragOver step: the Board's Tasks in their new order, and the moves. */
export type TaskDragStep = { tasks: Task[]; updates: TaskMoveUpdate[] };

/**
 * Start a drag: cancel the Board's in-flight fetch (its answer predates the
 * drag and would overwrite the preview) and hold Realtime refreshes until the
 * drop or cancel (`holdRefresh` returns the release).
 */
export function startTaskDragGesture(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    options?: { holdRefresh?: () => () => void }
): TaskDragGesture {
    const queryKey = taskKeys.board(projectId, boardId);
    void queryClient.cancelQueries({ exact: true, queryKey });
    const release = options?.holdRefresh?.() ?? (() => {});

    /** The cache when the first preview was shown. */
    let start: BoardTasksCache | undefined;
    /** The cache as the last preview left it. */
    let lastShown: BoardTasksCache | undefined;
    /** Statuses this drag set (dragged Tasks only). */
    const ownStatus = new Map<string, TaskStatus>();
    /** Positions this drag set (dragged Tasks and renumbered ones). */
    const ownPosition = new Map<string, number>();
    let ended = false;

    const read = () => queryClient.getQueryData<BoardTasksCache>(queryKey);

    /** This drag's moves still showing in `current`, as `start` → now. */
    const ownMoves = (current: BoardTasksCache): TaskMoveUpdate[] => {
        if (!start) return [];
        const startById = new Map(start.tasks.map((item) => [item.id, item]));
        const updates: TaskMoveUpdate[] = [];
        for (const item of current.tasks) {
            if (!ownStatus.has(item.id) && !ownPosition.has(item.id)) continue;
            const before = startById.get(item.id);
            if (!before) continue;
            // A status this drag did not set must be the one it started with:
            // otherwise someone else's change would be saved as this user's.
            const expectedStatus = ownStatus.get(item.id) ?? before.status;
            if (item.status !== expectedStatus) continue;
            const position = current.taskPositions.get(item.id);
            if (
                ownPosition.has(item.id) &&
                position !== ownPosition.get(item.id)
            ) {
                continue;
            }
            if (
                item.status === before.status &&
                position === start.taskPositions.get(item.id)
            ) {
                continue;
            }
            updates.push({
                id: item.id,
                position: position ?? 0,
                status: item.status,
            });
        }
        return updates;
    };

    /** `start` with only `updates` applied: the edit a rollback undoes. */
    const shownEdit = (updates: readonly TaskMoveUpdate[]) => {
        const byId = new Map(updates.map((update) => [update.id, update]));
        const taskPositions = new Map(start!.taskPositions);
        for (const update of updates) {
            taskPositions.set(update.id, update.position);
        }
        return {
            taskPositions,
            tasks: start!.tasks.map((item) => {
                const update = byId.get(item.id);
                return update && update.status !== item.status
                    ? { ...item, status: update.status }
                    : item;
            }),
        };
    };

    const end = () => {
        ended = true;
        release();
    };

    return {
        cancel: () => {
            if (ended) return false;
            const current = read();
            const shown = start !== undefined;
            if (start && current) {
                if (current === lastShown) {
                    // Nothing else changed the Board: back exactly, order too.
                    queryClient.setQueryData(queryKey, start);
                } else {
                    const updates = ownMoves(current);
                    if (updates.length > 0) {
                        holdOptimisticEdit(
                            queryClient,
                            projectId,
                            boardId,
                            start,
                            shownEdit(updates)
                        )();
                    }
                }
            }
            end();
            return shown;
        },
        drop: (save) => {
            if (ended) return;
            try {
                const current = read();
                if (!start || !current) return;
                const updates = ownMoves(current);
                if (updates.length === 0) return;
                // The preview is already in the cache: no new edit, but a
                // failed write goes back to where the drag started.
                const rollback = holdOptimisticEdit(
                    queryClient,
                    projectId,
                    boardId,
                    start,
                    shownEdit(updates)
                );
                save({ rollback, updates });
            } finally {
                // After `save` started the move: its settle refreshes.
                end();
            }
        },
        preview: (step) => {
            if (ended) return;
            const current = read();
            if (!current) return;
            start ??= current;
            const previousById = new Map(
                current.tasks.map((item) => [item.id, item])
            );
            for (const update of step.updates) {
                const previous = previousById.get(update.id);
                if (previous && previous.status !== update.status) {
                    ownStatus.set(update.id, update.status);
                }
                if (current.taskPositions.get(update.id) !== update.position) {
                    ownPosition.set(update.id, update.position);
                }
            }
            queryClient.setQueryData<BoardTasksCache>(queryKey, {
                taskPositions: new Map([
                    ...current.taskPositions,
                    ...step.updates.map(
                        (update) => [update.id, update.position] as const
                    ),
                ]),
                tasks: step.tasks,
            });
            // Read back: the cache may keep an equal earlier object.
            lastShown = read();
        },
    };
}
