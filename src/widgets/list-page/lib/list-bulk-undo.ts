// Undo of a List bulk edit: each Task the edit changed gets back the value it
// had right before its own write, through the same per-Task write as the
// edit, so Activity and Notifications are written again. A Task that no
// longer holds the value the edit set was changed by someone since: undo
// leaves it and lists it. An archive has no undo here: a restore brings a
// Task back into the Backlog, not where it was (each Board's Archive does it).
import type { TaskAssignee, TaskPriority } from "@/entities/task";
import type { ListTask } from "@/features/list";

import { isTaskEstimate } from "@/entities/task";
import {
    type ListBulkChange,
    type ListBulkStep,
} from "@/widgets/list-page/lib/list-bulk-action";

/**
 * A Task's values as read right before its write (the List row, or a fresh
 * read where the write has one), or as read again before the undo.
 */
export type ListBulkBefore = {
    assignee?: Pick<TaskAssignee, "id">;
    estimate?: number;
    priority?: TaskPriority;
    sprintId?: string;
    /** Its place in its Sprint, or in the Backlog. */
    sprintPosition?: number;
    status: string;
};

/** How to put back one Task a bulk edit changed. */
export type ListBulkRevert = {
    /** The write that puts the Task back. */
    change: ListBulkChange;
    /** What the bulk edit wrote: undo skips the Task once it holds another. */
    set: ListBulkChange;
    /** The place the Task had in its Sprint or the Backlog. */
    sprintPosition?: number;
    task: ListTask;
};

/**
 * How to put `task` back after the bulk edit wrote `set`, from its values
 * right before that write. `undefined` when there is no way back: an archive,
 * or a Priority the Task did not have. A Label write went through only when
 * it added or took off that Label, so its undo does the opposite.
 */
export function listBulkRevert(
    task: ListTask,
    set: ListBulkChange,
    before: ListBulkBefore
): ListBulkRevert | undefined {
    const revert = (change: ListBulkChange): ListBulkRevert => ({
        change,
        set,
        task,
    });
    switch (set.kind) {
        case "addLabel": {
            return revert({ kind: "removeLabel", labelId: set.labelId });
        }
        case "archive": {
            return undefined;
        }
        case "assignee": {
            return revert({
                assigneeId: before.assignee?.id ?? null,
                kind: "assignee",
            });
        }
        case "estimate": {
            return revert({
                estimate: isTaskEstimate(before.estimate)
                    ? before.estimate
                    : null,
                kind: "estimate",
            });
        }
        case "priority": {
            return before.priority === undefined
                ? undefined
                : revert({ kind: "priority", priority: before.priority });
        }
        case "removeLabel": {
            return revert({ kind: "addLabel", labelId: set.labelId });
        }
        case "sprint": {
            return {
                ...revert({
                    kind: "sprint",
                    sprintId: before.sprintId ?? null,
                }),
                sprintPosition: before.sprintPosition,
            };
        }
        case "status": {
            return revert({ kind: "status", status: before.status });
        }
    }
}

/**
 * What the undo does to each Task, in the order given, from the Tasks as they
 * are now (by id; an archived Task is not among them): put it back, or skip
 * it when it no longer holds the value the bulk edit set. A Label is checked
 * at the write, against the Task's Labels then.
 */
export function planListBulkUndo(
    reverts: readonly ListBulkRevert[],
    now: ReadonlyMap<string, ListBulkBefore>
): ListBulkStep[] {
    return reverts.map(({ change, set, task }) => {
        const current = now.get(task.id);
        if (!current) return { kind: "skip", reason: "archived", task };
        return holds(current, set)
            ? { change, kind: "change", task }
            : { kind: "skip", reason: "changedSince", task };
    });
}

/** Whether the Task still holds the value `set` wrote; Labels pass here. */
function holds(task: ListBulkBefore, set: ListBulkChange): boolean {
    switch (set.kind) {
        case "addLabel":
        case "archive":
        case "removeLabel": {
            return true;
        }
        case "assignee": {
            return (task.assignee?.id ?? null) === set.assigneeId;
        }
        case "estimate": {
            return (task.estimate ?? null) === set.estimate;
        }
        case "priority": {
            return task.priority === set.priority;
        }
        case "sprint": {
            return (task.sprintId ?? null) === set.sprintId;
        }
        case "status": {
            return task.status === set.status;
        }
    }
}
