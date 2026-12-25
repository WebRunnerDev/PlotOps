import type { Task, TaskStatus } from "@/entities/task";
import type { TaskMoveUpdate } from "@/features/tasks/lib/reorder-tasks-in-memory";

type TasksMove = { tasks: Task[]; updates: TaskMoveUpdate[] };

/**
 * `move` with the Tasks in `returningIds` put back in the column, and after
 * the neighbour, they had in `startTasks` (the Board when the drag began).
 * A drag's earlier steps may have left them in a column it passed, or in
 * another place of their own.
 */
export function returnTasksInMemory(
    move: TasksMove,
    returningIds: ReadonlySet<string>,
    startTasks: readonly Task[]
): TasksMove {
    const tasks = [...move.tasks];
    const affectedStatuses = new Set<TaskStatus>();

    // In start order, so a returned neighbour is back before the next one.
    for (const start of startTasks) {
        if (!returningIds.has(start.id)) continue;
        const index = tasks.findIndex((task) => task.id === start.id);
        const task = tasks[index];
        if (!task) continue;

        affectedStatuses.add(task.status).add(start.status);
        tasks.splice(index, 1);
        tasks.splice(returnIndex(tasks, start, startTasks), 0, {
            ...task,
            status: start.status,
        });
    }
    const moved = tasks.some((task, index) => {
        const before = move.tasks[index];
        return task.id !== before?.id || task.status !== before.status;
    });
    if (!moved) return move;

    const updates = new Map(move.updates.map((update) => [update.id, update]));
    for (const status of affectedStatuses) {
        const columnTasks = tasks.filter((task) => task.status === status);
        for (const [position, { id }] of columnTasks.entries()) {
            updates.set(id, { id, position, status });
        }
    }
    return { tasks, updates: [...updates.values()] };
}

/** Right after the nearest Task that was above `start` and still is there. */
function returnIndex(
    tasks: readonly Task[],
    start: Task,
    startTasks: readonly Task[]
): number {
    const above = new Set(
        startTasks
            .slice(0, startTasks.indexOf(start))
            .filter((task) => task.status === start.status)
            .map((task) => task.id)
    );
    const neighbour = tasks.findLastIndex(
        (task) => task.status === start.status && above.has(task.id)
    );
    if (neighbour !== -1) return neighbour + 1;
    const columnStart = tasks.findIndex((task) => task.status === start.status);
    return columnStart === -1 ? tasks.length : columnStart;
}
