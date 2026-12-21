import type { QueryLoadView } from "@/shared/lib/query-load-view";

export type BoardDoneColumn = {
    id: string;
    isDone: boolean;
};

/** The Tasks a picker lists, or why it lists none yet. */
type HideCompletedView<T> =
    { kind: "error" } | { kind: "loading" } | { kind: "ready"; tasks: T[] };

export function doneColumnIdSet(
    columns: ReadonlyArray<BoardDoneColumn>
): Set<string> {
    return new Set(
        columns.filter((column) => column.isDone).map((column) => column.id)
    );
}

export function hideCompletedBoardTasks<T extends { status: string }>(
    tasks: readonly T[],
    doneColumnIds: ReadonlySet<string>,
    hideCompleted: boolean
): T[] {
    if (!hideCompleted || doneColumnIds.size === 0) {
        return [...tasks];
    }

    return tasks.filter((task) => !doneColumnIds.has(task.status));
}

/**
 * `hideCompletedBoardTasks` once the columns that tell Done are here. With
 * hide on and the columns still loading or failed, the view says so: no
 * Done Task is hidden or shown blindly (TASK-322).
 */
export function resolveHideCompletedTasks<T extends { status: string }>(
    tasks: readonly T[],
    options: {
        columnsLoad: QueryLoadView<string>["kind"];
        doneColumnIds: ReadonlySet<string>;
        hideCompleted: boolean;
    }
): HideCompletedView<T> {
    const { columnsLoad, doneColumnIds, hideCompleted } = options;
    if (hideCompleted && columnsLoad !== "ready") return { kind: columnsLoad };
    return {
        kind: "ready",
        tasks: hideCompletedBoardTasks(tasks, doneColumnIds, hideCompleted),
    };
}
