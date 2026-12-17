import type { QueryClient } from "@tanstack/react-query";

import { hashKey } from "@tanstack/react-query";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";

/** One optimistic edit of a Board's Tasks cache, while its write is in flight. */
export interface TasksCacheRollback {
    /** The write failed: undo this edit. */
    (): void;
    /** The write went through: nothing to undo, forget the edit. */
    settle: () => void;
}

const NO_ROLLBACK: TasksCacheRollback = Object.assign(() => {}, {
    settle: () => {},
});

/**
 * An edit whose write is still in flight. `handedDown` holds values an
 * earlier edit's rollback passed on: this edit started from that edit's
 * optimistic value, so when it fails too it goes back past it, to the
 * value that earlier edit started from.
 */
type InFlightEdit = {
    after: BoardTasksCache;
    before: BoardTasksCache;
    handedDown: {
        fields: Map<string, Map<keyof Task, unknown>>;
        positions: Map<string, number | undefined>;
    };
};

/** In-flight edits per Board cache, oldest first. */
const inFlightEdits = new WeakMap<QueryClient, Map<string, InFlightEdit[]>>();

/** Changes this edit could not undo: something changed them since. */
type Overwritten = {
    fields: Array<{ key: keyof Task; taskId: string }>;
    positionTaskIds: string[];
};

/**
 * Optimistic edit of one Board's Tasks cache, for writes that must show before
 * `mutate` runs. It cancels the fetch as `use-sprints` does; it rolls back
 * only this edit:
 *
 * - cancels the Board's in-flight fetch first, so its answer (read before the
 *   write) cannot put the old values back;
 * - returns a rollback that undoes only this edit (Tasks it removed come
 *   back), so a failed write leaves other optimistic edits still in flight
 *   alone.
 *
 * Call `settle()` when the write goes through, `rollback()` when it fails.
 *
 * No cache yet (Board not loaded): nothing to edit, nothing to cancel.
 */
export function editTasksOptimistically(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    updater: (current: BoardTasksCache) => BoardTasksCache
): TasksCacheRollback {
    const queryKey = taskKeys.board(projectId, boardId);
    const current = queryClient.getQueryData<BoardTasksCache>(queryKey);
    if (!current) return NO_ROLLBACK;

    // Cancelling is synchronous: the fetch is dropped (and its state reverted)
    // before the edit below lands, so the edit is never overwritten.
    void queryClient.cancelQueries({ exact: true, queryKey });

    const after = updater(current);
    queryClient.setQueryData(queryKey, after);
    return tasksCacheRollback(queryClient, projectId, boardId, current, after);
}

/**
 * Hide Tasks from the Board at once (archive, delete); the rollback brings
 * back only these Tasks, in their places.
 */
export function hideTasksOptimistically(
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

/**
 * For an edit already shown step by step (a drag gesture's previews): cancel
 * the Board's in-flight fetch so it cannot land on the shown edit, and return
 * a rollback to `since`, where the edit started.
 *
 * `shown` is `since` with only this edit applied: other changes may have
 * landed in the cache while it was shown (a drag gesture knows its own
 * moves), and the rollback undoes only what differs between the two.
 */
export function holdOptimisticEdit(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    since: BoardTasksCache,
    shown: BoardTasksCache
): TasksCacheRollback {
    const queryKey = taskKeys.board(projectId, boardId);
    if (!queryClient.getQueryData<BoardTasksCache>(queryKey)) {
        return NO_ROLLBACK;
    }

    void queryClient.cancelQueries({ exact: true, queryKey });
    return tasksCacheRollback(queryClient, projectId, boardId, since, shown);
}

/**
 * Undo an edit shown step by step that will not be written (a cancelled
 * drag): as its rollback would, so only what differs between `since` and
 * `shown` goes back, and a change that landed since stays.
 */
export function undoOptimisticEdit(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    since: BoardTasksCache,
    shown: BoardTasksCache
) {
    // Never written, so never in flight: no later edit started from it.
    const edit = inFlightEdit(since, shown);
    queryClient.setQueryData<BoardTasksCache>(
        taskKeys.board(projectId, boardId),
        (current) =>
            current &&
            revertTasksCacheEdit(current, edit, {
                fields: [],
                positionTaskIds: [],
            })
    );
}

function boardEdits(queryClient: QueryClient, queryKey: readonly unknown[]) {
    let byBoard = inFlightEdits.get(queryClient);
    if (!byBoard) {
        byBoard = new Map();
        inFlightEdits.set(queryClient, byBoard);
    }
    const hash = hashKey(queryKey);
    let edits = byBoard.get(hash);
    if (!edits) {
        edits = [];
        byBoard.set(hash, edits);
    }
    return {
        edits,
        forget: (edit: InFlightEdit) => {
            const index = edits.indexOf(edit);
            if (index === -1) return;
            edits.splice(index, 1);
            if (edits.length === 0) byBoard.delete(hash);
        },
    };
}

/**
 * A failed edit whose change a later in-flight edit overwrote: that later
 * edit started from this edit's value (or would restore it, handed down
 * by an edit that failed before), which the server refused. Pass it
 * this edit's own starting value, so if it fails too it goes back to that.
 * A later value that did not start from this edit's (a refetch landed in
 * between) gets nothing.
 */
function handDown(
    failed: InFlightEdit,
    later: readonly InFlightEdit[],
    overwritten: Overwritten
) {
    for (const { key, taskId } of overwritten.fields) {
        const failedValue = taskIn(failed.after, taskId)?.[key];
        const next = later.find((edit) => {
            const before = taskIn(edit.before, taskId);
            const after = taskIn(edit.after, taskId);
            return (
                before !== undefined &&
                after !== undefined &&
                !Object.is(before[key], after[key]) &&
                Object.is(restoredField(edit, taskId, key), failedValue)
            );
        });
        if (!next) continue;
        let handed = next.handedDown.fields.get(taskId);
        if (!handed) {
            handed = new Map();
            next.handedDown.fields.set(taskId, handed);
        }
        handed.set(key, restoredField(failed, taskId, key));
    }

    for (const taskId of overwritten.positionTaskIds) {
        const failedPosition = failed.after.taskPositions.get(taskId);
        const next = later.find(
            (edit) =>
                edit.before.taskPositions.get(taskId) !==
                    edit.after.taskPositions.get(taskId) &&
                restoredPosition(edit, taskId) === failedPosition
        );
        next?.handedDown.positions.set(
            taskId,
            restoredPosition(failed, taskId)
        );
    }
}

function inFlightEdit(
    before: BoardTasksCache,
    after: BoardTasksCache
): InFlightEdit {
    return {
        after,
        before,
        handedDown: { fields: new Map(), positions: new Map() },
    };
}

/** What this edit restores a field to: a value handed down, or `before`. */
function restoredField(edit: InFlightEdit, taskId: string, key: keyof Task) {
    const handed = edit.handedDown.fields.get(taskId);
    if (handed?.has(key)) return handed.get(key);
    return taskIn(edit.before, taskId)?.[key];
}

function restoredPosition(edit: InFlightEdit, taskId: string) {
    const { positions } = edit.handedDown;
    return positions.has(taskId)
        ? positions.get(taskId)
        : edit.before.taskPositions.get(taskId);
}

/**
 * Put back each Task `before` had and this edit removed, if it is still
 * absent: after the nearest Task that preceded it in `before`.
 */
function restoreRemovedTasks(
    tasks: Task[],
    before: BoardTasksCache,
    afterById: ReadonlyMap<string, Task>
): Task[] {
    let restored = tasks;
    for (const [beforeIndex, task] of before.tasks.entries()) {
        if (afterById.has(task.id)) continue;
        if (restored.some((item) => item.id === task.id)) continue;
        if (restored === tasks) restored = [...tasks];
        let insertAt = 0;
        for (let index = beforeIndex - 1; index >= 0; index -= 1) {
            const previousId = before.tasks[index]!.id;
            const found = restored.findIndex((item) => item.id === previousId);
            if (found !== -1) {
                insertAt = found + 1;
                break;
            }
        }
        restored.splice(insertAt, 0, task);
    }
    return restored;
}

function revertTaskFields(
    current: Task,
    before: Task,
    after: Task,
    edit: InFlightEdit,
    overwritten: Overwritten
): Task {
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(after),
    ]) as Set<keyof Task>;
    let next: Task | undefined;
    for (const key of keys) {
        if (Object.is(before[key], after[key])) continue;
        if (!Object.is(current[key], after[key])) {
            overwritten.fields.push({ key, taskId: current.id });
            continue;
        }
        next ??= { ...current };
        const restored = restoredField(edit, current.id, key);
        if (restored === undefined) {
            delete next[key];
        } else {
            (next as Record<keyof Task, unknown>)[key] = restored;
        }
    }
    return next ?? current;
}

function revertTasksCacheEdit(
    current: BoardTasksCache,
    edit: InFlightEdit,
    overwritten: Overwritten
): BoardTasksCache {
    const { after, before } = edit;
    const beforeById = new Map(before.tasks.map((task) => [task.id, task]));
    const afterById = new Map(after.tasks.map((task) => [task.id, task]));

    let tasksChanged = false;
    const edited = current.tasks.map((task) => {
        const beforeTask = beforeById.get(task.id);
        const afterTask = afterById.get(task.id);
        if (!beforeTask || !afterTask || beforeTask === afterTask) return task;
        const reverted = revertTaskFields(
            task,
            beforeTask,
            afterTask,
            edit,
            overwritten
        );
        if (reverted !== task) tasksChanged = true;
        return reverted;
    });
    const tasks = restoreRemovedTasks(edited, before, afterById);
    if (tasks !== edited) tasksChanged = true;

    let taskPositions = current.taskPositions;
    for (const [id, afterPosition] of after.taskPositions) {
        const beforePosition = before.taskPositions.get(id);
        if (beforePosition === afterPosition) continue;
        if (current.taskPositions.get(id) !== afterPosition) {
            overwritten.positionTaskIds.push(id);
            continue;
        }
        if (taskPositions === current.taskPositions) {
            taskPositions = new Map(current.taskPositions);
        }
        const restored = restoredPosition(edit, id);
        if (restored === undefined) {
            taskPositions.delete(id);
        } else {
            taskPositions.set(id, restored);
        }
    }
    // Positions this edit removed (with their Tasks), if still absent.
    for (const [id, beforePosition] of before.taskPositions) {
        if (after.taskPositions.has(id) || current.taskPositions.has(id)) {
            continue;
        }
        if (taskPositions === current.taskPositions) {
            taskPositions = new Map(current.taskPositions);
        }
        taskPositions.set(id, beforePosition);
    }

    if (!tasksChanged && taskPositions === current.taskPositions) {
        return current;
    }
    return { taskPositions, tasks: tasksChanged ? tasks : current.tasks };
}

function taskIn(cache: BoardTasksCache, taskId: string) {
    return cache.tasks.find((task) => task.id === taskId);
}

/**
 * Rollback for an edit already in the cache: `before` is the cache it started
 * from, `after` the cache it produced (a drag gesture builds it over several
 * steps). Each Task field and position this edit changed goes back to
 * `before`, unless something else changed it since (a later edit or a
 * refetch): that newer value stays. A Task this edit removed comes back,
 * with its position, unless something put it back already.
 *
 * Two in-flight edits of one field (low → high → urgent): when the first
 * fails, the second's rollback is told to go back to "low", since "high"
 * was refused. `settle` (the write went through) forgets the edit.
 */
function tasksCacheRollback(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    before: BoardTasksCache,
    after: BoardTasksCache
): TasksCacheRollback {
    const queryKey = taskKeys.board(projectId, boardId);
    const edit = inFlightEdit(before, after);
    const { edits, forget } = boardEdits(queryClient, queryKey);
    edits.push(edit);

    const rollback = () => {
        const current = queryClient.getQueryData<BoardTasksCache>(queryKey);
        if (current) {
            const overwritten: Overwritten = {
                fields: [],
                positionTaskIds: [],
            };
            queryClient.setQueryData(
                queryKey,
                revertTasksCacheEdit(current, edit, overwritten)
            );
            const index = edits.indexOf(edit);
            if (index !== -1) {
                handDown(edit, edits.slice(index + 1), overwritten);
            }
        }
        forget(edit);
    };
    return Object.assign(rollback, { settle: () => forget(edit) });
}
