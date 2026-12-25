import {
    type ParentGateTask,
    taskDoneRefusal,
    type TaskDoneRefusal,
    type TaskLinkEdge,
} from "@/features/tasks/lib/task-structure";

/**
 * Which Tasks of one move may enter Done together. A Task that waits only for
 * others of the same move (its Subtasks, its blockers) may: they enter first.
 *
 * `allowedIds` is in saving order, each Task after the ones it waits for: the
 * server and Guest Mode check the Done rules Task by Task in that order.
 */
export function resolveDoneMoves(
    enteringIds: readonly string[],
    tasks: readonly ParentGateTask[],
    links: readonly TaskLinkEdge[]
): { allowedIds: string[]; refusals: Map<string, TaskDoneRefusal> } {
    const entering = new Set(enteringIds);
    const allowedIds: string[] = [];
    const refusals = new Map<string, TaskDoneRefusal>();
    let gates = tasks.map((task) =>
        entering.has(task.id) ? { ...task, isDone: false } : task
    );

    let waiting = [...entering];
    let allowedBefore: number;
    do {
        allowedBefore = allowedIds.length;
        refusals.clear();
        for (const id of waiting) {
            const reason = taskDoneRefusal(id, gates, links);
            if (reason) {
                refusals.set(id, reason);
                continue;
            }
            allowedIds.push(id);
            gates = gates.map((task) =>
                task.id === id ? { ...task, isDone: true } : task
            );
        }
        waiting = [...refusals.keys()];
    } while (waiting.length > 0 && allowedIds.length > allowedBefore);

    return { allowedIds, refusals };
}
