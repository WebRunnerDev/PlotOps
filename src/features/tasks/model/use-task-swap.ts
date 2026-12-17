import { useEffect } from "react";

import type { Task } from "@/entities/task";

import { useTasksUiStore } from "@/entities/task";
import { resolveTaskSwapAnimation } from "@/features/tasks/model/resolve-task-swap-animation";

/**
 * The slide between a Task and its Subtask when one opens from the other.
 * `taskSwapEpoch` goes into the content's key, so the new Task animates in.
 */
export function useTaskSwap({
    archivedTasks,
    projectTasks,
    task,
    tasks,
}: {
    archivedTasks: Task[];
    projectTasks: Task[];
    task: Task | undefined;
    tasks: Task[];
}) {
    const taskSwapEpoch = useTasksUiStore((state) => state.taskSwapEpoch);
    const taskSwapFromId = useTasksUiStore((state) => state.taskSwapFromId);
    const clearTaskSwap = useTasksUiStore((state) => state.clearTaskSwap);
    const swapFromTask =
        taskSwapFromId == undefined
            ? undefined
            : (tasks.find((item) => item.id === taskSwapFromId) ??
              archivedTasks.find((item) => item.id === taskSwapFromId) ??
              projectTasks.find((item) => item.id === taskSwapFromId));
    const {
        direction: taskSwapDirection,
        shouldAnimate: shouldAnimateTaskSwap,
    } = resolveTaskSwapAnimation({
        currentId: task?.id,
        currentParentId: task?.parentId,
        previousId: taskSwapFromId,
        previousParentId: swapFromTask?.parentId,
    });

    useEffect(() => {
        if (!shouldAnimateTaskSwap || taskSwapEpoch === 0) return;

        const timeoutId = globalThis.setTimeout(() => {
            clearTaskSwap();
        }, 350);

        return () => {
            globalThis.clearTimeout(timeoutId);
        };
    }, [clearTaskSwap, shouldAnimateTaskSwap, taskSwapEpoch]);

    return { shouldAnimateTaskSwap, taskSwapDirection, taskSwapEpoch };
}
