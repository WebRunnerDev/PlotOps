import type { BoardColumn } from "@/features/boards";
import type { QueryLoadView } from "@/shared/lib/query-load-view";

/** A blocker's state as the drawer shows it (`has_open_blocker`, BUG-299). */
export type BlockerState = "done" | "open" | "unknown";

/** The status of a Task (or a linked Task) as its Board's columns tell it. */
export type ColumnStatus =
    | { column: BoardColumn; kind: "column" }
    | { kind: "error" }
    | { kind: "loading" }
    /** The columns loaded, and none of its Board is this status. */
    | { kind: "missing" };

/**
 * Header tone of the Blocked by group: blocked while any blocker is open,
 * resolved once every one is Done, else unknown (some still loading).
 */
export function blockerGroupTone(
    states: readonly BlockerState[]
): "blockedBy" | "resolvedBlocker" | "unknownBlocker" {
    if (states.includes("open")) return "blockedBy";
    if (states.every((state) => state === "done")) return "resolvedBlocker";
    return "unknownBlocker";
}

/**
 * A blocker no longer blocks once it sits in a Done column. Until its Board's
 * columns load (or when they fail) that is unknown, never open (TASK-322).
 */
export function blockerState(status: ColumnStatus): BlockerState {
    if (status.kind === "loading" || status.kind === "error") return "unknown";
    return status.kind === "column" && status.column.isDone ? "done" : "open";
}

/**
 * Which column of its Board the Task sits in. While the columns load or after
 * they fail, the status is that, not a column name nor "not found": an empty
 * list there reads as "no such column" (TASK-322).
 */
export function resolveColumnStatus(
    columnsByBoardId: ReadonlyMap<string, readonly BoardColumn[]>,
    columnsLoad: QueryLoadView<string>["kind"],
    task: { boardId: string; status: string }
): ColumnStatus {
    if (columnsLoad !== "ready") return { kind: columnsLoad };
    const column = columnsByBoardId
        .get(task.boardId)
        ?.find((candidate) => candidate.id === task.status);
    return column ? { column, kind: "column" } : { kind: "missing" };
}
