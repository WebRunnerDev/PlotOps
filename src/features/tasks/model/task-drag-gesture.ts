import type { QueryClient } from "@tanstack/react-query";

import type { BoardTasksCache, Task, TaskStatus } from "@/entities/task";
import type { TaskMoveUpdate } from "@/features/tasks/lib/reorder-tasks-in-memory";

import { taskKeys } from "@/entities/task";

import {
    holdOptimisticEdit,
    type TasksCacheRollback,
    undoOptimisticEdit,
} from "./optimistic-tasks-edit";

/**
 * One drag of Tasks on a Board (#424). The drag shows each dragOver step at
 * once and saves only on the drop; meanwhile other changes can land in the
 * same cache (an edit settling, a refetch from elsewhere). The gesture knows
 * which moves are its own, so:
 *
 * - the drop saves only those: the status of each dragged Task and the
 *   positions the drag renumbered (`keepStatus`: saved only while the Task
 *   still has the status the Board shows), never a status this drag did not
 *   set;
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
    /** The Board's Tasks before the first step; undefined until it is shown. */
    startTasks: () => Task[] | undefined;
};

/** One dragOver step: the Board's Tasks in their new order, and the moves. */
export type TaskDragStep = { tasks: Task[]; updates: TaskMoveUpdate[] };

/** The moves a drop saves, with the rollback for a refused write. */
type TaskDragDrop = {
    rollback: TasksCacheRollback;
    updates: TaskMoveUpdate[];
};

/** The Board's Tasks after one move step: its order, and its new positions. */
export function applyTaskMoves(
    cache: BoardTasksCache,
    step: TaskDragStep
): BoardTasksCache {
    return {
        taskPositions: new Map([
            ...cache.taskPositions,
            ...step.updates.map(
                (update) => [update.id, update.position] as const
            ),
        ]),
        tasks: step.tasks,
    };
}

/**
 * Start a drag: cancel the Board's in-flight fetch (its answer predates the
 * drag and would overwrite the preview) and hold Realtime refreshes until the
 * drop or cancel (`holdRefresh` returns the release).
 */
export function startTaskDragGesture(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    options: { holdRefresh: () => () => void }
): TaskDragGesture {
    const queryKey = taskKeys.board(projectId, boardId);
    void queryClient.cancelQueries({ exact: true, queryKey });
    const release = options.holdRefresh();

    /** The cache when the first preview was shown. */
    let start: BoardTasksCache | undefined;
    /** The cache as the last preview left it. */
    let lastShown: BoardTasksCache | undefined;
    /** Something other than this drag changed the cache between previews. */
    let othersChanged = false;
    /** Statuses this drag set (dragged Tasks only). */
    const ownStatus = new Map<string, TaskStatus>();
    /** Positions this drag set (dragged Tasks and renumbered ones). */
    const ownPosition = new Map<string, number>();
    let ended = false;

    const read = () => queryClient.getQueryData<BoardTasksCache>(queryKey);

    /** This drag's moves still showing in `current`, as `from` → now. */
    const ownMoves = (
        from: BoardTasksCache,
        current: BoardTasksCache
    ): TaskMoveUpdate[] => {
        const fromById = new Map(from.tasks.map((item) => [item.id, item]));
        const updates: TaskMoveUpdate[] = [];
        for (const item of current.tasks) {
            if (!ownStatus.has(item.id) && !ownPosition.has(item.id)) continue;
            const before = fromById.get(item.id);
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
                position === from.taskPositions.get(item.id)
            ) {
                continue;
            }
            updates.push({
                id: item.id,
                // Only renumbered: the write keeps whatever status the Task
                // has by then, so another Member's move is not reverted.
                ...(ownStatus.has(item.id) ? {} : { keepStatus: true }),
                position: position ?? 0,
                status: item.status,
            });
        }
        return updates;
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
                if (!othersChanged && current === lastShown) {
                    // Only this drag changed the Board: back exactly, order too.
                    queryClient.setQueryData(queryKey, start);
                } else {
                    const updates = ownMoves(start, current);
                    if (updates.length > 0) {
                        undoOptimisticEdit(
                            queryClient,
                            projectId,
                            boardId,
                            start,
                            cacheWithOnlyMoves(start, updates)
                        );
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
                const updates = ownMoves(start, current);
                if (updates.length === 0) return;
                // The preview is already in the cache: no new edit, but a
                // failed write goes back to where the drag started.
                const rollback = holdOptimisticEdit(
                    queryClient,
                    projectId,
                    boardId,
                    start,
                    cacheWithOnlyMoves(start, updates)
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
            if (lastShown && current !== lastShown) othersChanged = true;
            const startStatus = new Map(
                start.tasks.map((item) => [item.id, item.status])
            );
            const previousById = new Map(
                current.tasks.map((item) => [item.id, item])
            );
            for (const update of step.updates) {
                const previous = previousById.get(update.id);
                if (previous && previous.status !== update.status) {
                    if (startStatus.get(update.id) === update.status) {
                        // Back where it began: at most renumbered.
                        ownStatus.delete(update.id);
                    } else {
                        ownStatus.set(update.id, update.status);
                    }
                }
                if (current.taskPositions.get(update.id) !== update.position) {
                    ownPosition.set(update.id, update.position);
                }
            }
            queryClient.setQueryData(queryKey, applyTaskMoves(current, step));
            // Read back: the cache may keep an equal earlier object.
            lastShown = read();
        },
        startTasks: () => start?.tasks,
    };
}

/** `start` with only `updates` applied: the edit a rollback undoes. */
function cacheWithOnlyMoves(
    start: BoardTasksCache,
    updates: TaskMoveUpdate[]
): BoardTasksCache {
    const byId = new Map(updates.map((update) => [update.id, update]));
    return applyTaskMoves(start, {
        tasks: start.tasks.map((item) => {
            const update = byId.get(item.id);
            return update && update.status !== item.status
                ? { ...item, status: update.status }
                : item;
        }),
        updates,
    });
}
