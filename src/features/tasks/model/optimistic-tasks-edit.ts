import type { QueryClient } from "@tanstack/react-query";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";

/** Undo one optimistic edit of a Board's Tasks cache. */
export type TasksCacheRollback = () => void;

const NO_ROLLBACK: TasksCacheRollback = () => {};

/**
 * Optimistic edit of one Board's Tasks cache (the `use-sprints` pattern, for
 * writes that must show before `mutate` runs):
 *
 * - cancels the Board's in-flight fetch first, so its answer (read before the
 *   write) cannot put the old values back;
 * - returns a rollback that undoes only this edit, so a failed write leaves
 *   other optimistic edits still in flight alone.
 *
 * No cache yet (Board not loaded): nothing to edit, nothing to cancel.
 */
export function editTasksOptimistically(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    updater: (current: BoardTasksCache) => BoardTasksCache,
    options?: {
        /**
         * Where the edit started when it was already partly shown (a drag
         * gesture previews each step): the rollback returns to this cache.
         */
        since?: BoardTasksCache;
    }
): TasksCacheRollback {
    const queryKey = taskKeys.board(projectId, boardId);
    const current = queryClient.getQueryData<BoardTasksCache>(queryKey);
    if (!current) return NO_ROLLBACK;

    // Cancelling is synchronous: the fetch is dropped (and its state reverted)
    // before the edit below lands, so the edit is never overwritten.
    void queryClient.cancelQueries({ exact: true, queryKey });

    const after = updater(current);
    queryClient.setQueryData(queryKey, after);
    return tasksCacheRollback(
        queryClient,
        projectId,
        boardId,
        options?.since ?? current,
        after
    );
}

/**
 * For an edit already shown step by step (a drag gesture's previews): cancel
 * the Board's in-flight fetch so it cannot land on the shown edit, and return
 * a rollback to `since`, where the edit started.
 */
export function holdOptimisticEdit(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    since: BoardTasksCache
): TasksCacheRollback {
    return editTasksOptimistically(
        queryClient,
        projectId,
        boardId,
        (current) => current,
        { since }
    );
}

function revertTaskFields(current: Task, before: Task, after: Task): Task {
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(after),
    ]) as Set<keyof Task>;
    let next: Task | undefined;
    for (const key of keys) {
        if (Object.is(before[key], after[key])) continue;
        if (!Object.is(current[key], after[key])) continue;
        next ??= { ...current };
        if (before[key] === undefined) {
            delete next[key];
        } else {
            (next as Record<keyof Task, unknown>)[key] = before[key];
        }
    }
    return next ?? current;
}

function revertTasksCacheEdit(
    current: BoardTasksCache,
    before: BoardTasksCache,
    after: BoardTasksCache
): BoardTasksCache {
    const beforeById = new Map(before.tasks.map((task) => [task.id, task]));
    const afterById = new Map(after.tasks.map((task) => [task.id, task]));

    let tasksChanged = false;
    const tasks = current.tasks.map((task) => {
        const beforeTask = beforeById.get(task.id);
        const afterTask = afterById.get(task.id);
        if (!beforeTask || !afterTask || beforeTask === afterTask) return task;
        const reverted = revertTaskFields(task, beforeTask, afterTask);
        if (reverted !== task) tasksChanged = true;
        return reverted;
    });

    let taskPositions = current.taskPositions;
    for (const [id, afterPosition] of after.taskPositions) {
        const beforePosition = before.taskPositions.get(id);
        if (beforePosition === afterPosition) continue;
        if (current.taskPositions.get(id) !== afterPosition) continue;
        if (taskPositions === current.taskPositions) {
            taskPositions = new Map(current.taskPositions);
        }
        if (beforePosition === undefined) {
            taskPositions.delete(id);
        } else {
            taskPositions.set(id, beforePosition);
        }
    }

    if (!tasksChanged && taskPositions === current.taskPositions) {
        return current;
    }
    return { taskPositions, tasks: tasksChanged ? tasks : current.tasks };
}

/**
 * Rollback for an edit already in the cache: `before` is the cache it started
 * from, `after` the cache it produced (a drag gesture builds it over several
 * steps). Each Task field and position this edit changed goes back to
 * `before`, unless something else changed it since (a later edit or a
 * refetch): that newer value stays.
 */
function tasksCacheRollback(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    before: BoardTasksCache,
    after: BoardTasksCache
): TasksCacheRollback {
    return () => {
        const queryKey = taskKeys.board(projectId, boardId);
        const current = queryClient.getQueryData<BoardTasksCache>(queryKey);
        if (!current) return;
        queryClient.setQueryData(
            queryKey,
            revertTasksCacheEdit(current, before, after)
        );
    };
}
