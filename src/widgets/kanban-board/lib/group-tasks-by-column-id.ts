import type { Task } from "@/entities/task";

/** Each column's Tasks by column id, in the order given; one pass over them. */
export function groupTasksByColumnId<T extends Pick<Task, "status">>(
    tasks: readonly T[]
): Map<string, T[]> {
    const tasksByColumnId = new Map<string, T[]>();
    for (const task of tasks) {
        const columnTasks = tasksByColumnId.get(task.status);
        if (columnTasks) columnTasks.push(task);
        else tasksByColumnId.set(task.status, [task]);
    }
    return tasksByColumnId;
}
