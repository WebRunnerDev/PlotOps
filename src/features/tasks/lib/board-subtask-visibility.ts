export type BoardSubtaskNode = {
    id: string;
    isDone: boolean;
    parentId?: string;
};

export type SubtaskProgress = {
    done: number;
    total: number;
};

/**
 * Done / total Subtasks of every Parent Task on the Board, by its id. One pass
 * over the Tasks: this runs again on each step of a drag.
 */
export function subtaskProgressByParentId(
    tasks: readonly BoardSubtaskNode[]
): Map<string, SubtaskProgress> {
    const progress = new Map<string, SubtaskProgress>();
    for (const { isDone, parentId } of tasks) {
        if (parentId === undefined) continue;
        const { done, total } = progress.get(parentId) ?? { done: 0, total: 0 };
        progress.set(parentId, {
            done: isDone ? done + 1 : done,
            total: total + 1,
        });
    }
    return progress;
}

export function visibleBoardTasks<T extends { parentId?: string }>(
    tasks: readonly T[],
    hideSubtasks: boolean
): T[] {
    if (!hideSubtasks) {
        return [...tasks];
    }

    return tasks.filter((task) => task.parentId === undefined);
}
