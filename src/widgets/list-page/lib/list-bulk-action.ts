// A bulk action on the List goes through each selected Task the way a single
// edit in the Task panel does (same request, same server checks, so Activity
// and Notifications are one per Task): it changes every Task it can and
// lists the rest with a reason. It never rolls the batch back.
import type { TaskEstimate, TaskPriority, TaskStatus } from "@/entities/task";
import type { ListTask } from "@/features/list";

import {
    epicRefusalFromError,
    parentGateRefusalFromError,
    taskDoneRefusalFromError,
} from "@/features/tasks";

/** At most this many Tasks are selected for one bulk action. */
export const LIST_BULK_LIMIT = 50;

/** What a bulk action does to every selected Task. */
export type ListBulkAction =
    ListBulkFieldChange | { columnName: string; kind: "column" };

/**
 * The write one Task gets, as the Task panel sends it: a column becomes that
 * Task's Board's own column.
 */
export type ListBulkChange =
    ListBulkFieldChange | { kind: "status"; status: TaskStatus };

/** Each Board's columns, by Board id. */
export type ListBulkColumns = ReadonlyMap<
    string,
    ReadonlyArray<{ id: string; isDone: boolean; name: string }>
>;

/** What a bulk action knows of the Project's Boards. */
export type ListBulkContext = {
    /** Each Board's columns, by Board id. */
    columnsByBoardId: ListBulkColumns;
    /** The Board of each Sprint, by Sprint id. */
    sprintBoardIds: ReadonlyMap<string, string>;
};

/** What a bulk action did to the selected Tasks. */
export type ListBulkResult = {
    changed: ListTask[];
    /** In the order the Tasks were given. */
    skipped: Array<{ reason: ListBulkSkipReason; task: ListTask }>;
    /** Already had the value: nothing was written for them. */
    unchanged: ListTask[];
};

export type ListBulkStep =
    | { change: ListBulkChange; kind: "change"; task: ListTask }
    | { kind: "skip"; reason: ListBulkSkipReason; task: ListTask }
    | { kind: "unchanged"; task: ListTask };

/** A change every selected Task gets as it is, and its write sends. */
type ListBulkFieldChange =
    | { assigneeId: null | string; kind: "assignee" }
    | { estimate: null | TaskEstimate; kind: "estimate" }
    | { kind: "addLabel"; labelId: string }
    | { kind: "archive" }
    | { kind: "priority"; priority: TaskPriority }
    | { kind: "removeLabel"; labelId: string }
    | { kind: "sprint"; sprintId: null | string };

/** Why a selected Task was left as it was. */
type ListBulkSkipReason =
    | "archived"
    | "changedSince"
    | "epicNoEstimate"
    | "epicNoSprint"
    | "failed"
    | "forbidden"
    | "noColumn"
    | "openBlocker"
    | "sprintOtherBoard"
    | "subtasksActive"
    | "subtasksNotDone";

/**
 * Thrown by an undo's write that finds the Task holds another value than the
 * one the bulk action set: someone changed it since, so undo leaves it.
 */
export class ListBulkChangedSinceError extends Error {
    constructor() {
        super("The Task was changed after the bulk action");
        this.name = "ListBulkChangedSinceError";
    }
}

/**
 * The columns a bulk move offers: those of the selected Tasks' Boards, a
 * name they share once (as the List matches it: trimmed, any case), as the
 * first of those Boards names it.
 */
export function listBulkColumnChoices(
    selected: readonly ListTask[],
    columnsByBoardId: ListBulkColumns
): Array<{ id: string; name: string }> {
    const choices = new Map<string, { id: string; name: string }>();
    for (const boardId of new Set(selected.map((task) => task.boardId))) {
        for (const column of columnsByBoardId.get(boardId) ?? []) {
            const key = columnKey(column.name);
            if (!choices.has(key)) choices.set(key, column);
        }
    }
    return [...choices.values()];
}

/**
 * What a bulk action does to each selected Task, in the order given: the
 * write it needs, nothing when the Task already has the value (a Label is
 * checked at the write, against the Task's Labels then), or why it is
 * skipped before any request (an archived Task, an Epic for a Sprint or an
 * Estimate, a Sprint or a column its Board does not have).
 */
export function planListBulkAction(
    action: ListBulkAction,
    tasks: readonly ListTask[],
    context: ListBulkContext
): ListBulkStep[] {
    return tasks.map((task) => planOne(action, task, context));
}

/**
 * Send each planned write, one at a time, and keep going after a refusal: a
 * Task the server refuses is listed with the reason read from the error.
 * Subtasks go before Parent Tasks. A Task a Done or archive gate refused is
 * tried again after a pass in which another Task went through: its Subtask or
 * blocker may have been in the same batch. `onProgress` hears how many Tasks
 * are done with, out of all given: first the ones planned as skipped or
 * unchanged, then once after each write, refused ones included.
 */
export async function runListBulkAction(
    steps: readonly ListBulkStep[],
    /** Sends one write; `false` when the Task had the value and none was sent. */
    apply: (task: ListTask, change: ListBulkChange) => Promise<boolean>,
    onProgress?: (finished: number, total: number) => void
): Promise<ListBulkResult> {
    const order = new Map(steps.map((step, index) => [step.task.id, index]));
    const changed: ListTask[] = [];
    const skipped: ListBulkResult["skipped"] = [];
    const unchanged: ListTask[] = [];
    const writes: Array<{ change: ListBulkChange; task: ListTask }> = [];
    for (const step of steps) {
        if (step.kind === "change") writes.push(step);
        else if (step.kind === "skip") skipped.push(step);
        else unchanged.push(step.task);
    }

    const total = steps.length;
    let finished = skipped.length + unchanged.length;
    onProgress?.(finished, total);
    let pending = [
        ...writes.filter((write) => write.task.parentId !== undefined),
        ...writes.filter((write) => write.task.parentId === undefined),
    ];
    while (pending.length > 0) {
        const gated: Array<{
            reason: ListBulkSkipReason;
            write: (typeof writes)[number];
        }> = [];
        let wentThrough = 0;
        for (const write of pending) {
            try {
                if (await apply(write.task, write.change)) {
                    changed.push(write.task);
                    wentThrough += 1;
                } else {
                    unchanged.push(write.task);
                }
                finished += 1;
                onProgress?.(finished, total);
            } catch (error) {
                const reason = skipReasonFromError(error);
                if (GATE_REASONS.has(reason)) {
                    gated.push({ reason, write });
                    continue;
                }
                skipped.push({ reason, task: write.task });
                finished += 1;
                onProgress?.(finished, total);
            }
        }
        // No Task went through in this pass: the gates stay shut.
        if (wentThrough === 0 || gated.length === 0) {
            for (const item of gated) {
                skipped.push({ reason: item.reason, task: item.write.task });
                finished += 1;
                onProgress?.(finished, total);
            }
            break;
        }
        pending = gated.map((item) => item.write);
    }

    skipped.sort(
        (left, right) =>
            (order.get(left.task.id) ?? 0) - (order.get(right.task.id) ?? 0)
    );
    return { changed, skipped, unchanged };
}

/**
 * The skipped Tasks to select for another try: only those the List shows.
 * `undefined` when none is shown or they already are the selection.
 */
export function skippedToSelect(
    result: ListBulkResult,
    shown: readonly ListTask[],
    selectedIds: ReadonlySet<string>
): string[] | undefined {
    const shownIds = new Set(shown.map((task) => task.id));
    const ids = result.skipped.flatMap(({ task }) =>
        shownIds.has(task.id) ? [task.id] : []
    );
    if (ids.length === 0) return undefined;
    const same =
        ids.length === selectedIds.size &&
        ids.every((id) => selectedIds.has(id));
    return same ? undefined : ids;
}

/** Refusals another Task of the same batch may lift. */
const GATE_REASONS = new Set<ListBulkSkipReason>([
    "openBlocker",
    "subtasksActive",
    "subtasksNotDone",
]);

/** Postgres `insufficient_privilege`: RLS or a Role check refused. */
const FORBIDDEN_CODE = "42501";

function changeOf(task: ListTask, change: ListBulkChange): ListBulkStep {
    return { change, kind: "change", task };
}

/** A column name as the List matches it: trimmed, any case. */
function columnKey(name: string): string {
    return name.trim().toLowerCase();
}

function planOne(
    action: ListBulkAction,
    task: ListTask,
    context: ListBulkContext
): ListBulkStep {
    const unchanged: ListBulkStep = { kind: "unchanged", task };
    if (action.kind === "archive") {
        return task.archivedAt ? unchanged : changeOf(task, action);
    }
    if (task.archivedAt) return skipOf(task, "archived");

    switch (action.kind) {
        // The Task's Labels are read at its write: `apply` tells whether it
        // already had the Label.
        case "addLabel":
        case "removeLabel": {
            return changeOf(task, action);
        }
        case "assignee": {
            return (task.assignee?.id ?? null) === action.assigneeId
                ? unchanged
                : changeOf(task, action);
        }
        case "column": {
            const name = columnKey(action.columnName);
            const column = context.columnsByBoardId
                .get(task.boardId)
                ?.find((item) => columnKey(item.name) === name);
            if (!column) return skipOf(task, "noColumn");
            return column.id === task.status
                ? unchanged
                : changeOf(task, { kind: "status", status: column.id });
        }
        case "estimate": {
            if ((task.estimate ?? null) === action.estimate) return unchanged;
            return task.type === "epic"
                ? skipOf(task, "epicNoEstimate")
                : changeOf(task, action);
        }
        case "priority": {
            return task.priority === action.priority
                ? unchanged
                : changeOf(task, action);
        }
        case "sprint": {
            if ((task.sprintId ?? null) === action.sprintId) return unchanged;
            if (task.type === "epic") return skipOf(task, "epicNoSprint");
            const sprintBoardId =
                action.sprintId === null
                    ? undefined
                    : context.sprintBoardIds.get(action.sprintId);
            return sprintBoardId !== undefined && sprintBoardId !== task.boardId
                ? skipOf(task, "sprintOtherBoard")
                : changeOf(task, action);
        }
    }
}

function skipOf(task: ListTask, reason: ListBulkSkipReason): ListBulkStep {
    return { kind: "skip", reason, task };
}

/** Why the server refused one Task's write. */
function skipReasonFromError(error: unknown): ListBulkSkipReason {
    if (error instanceof ListBulkChangedSinceError) return "changedSince";
    const doneReason = taskDoneRefusalFromError(error);
    if (doneReason === "open_blocker") return "openBlocker";
    if (doneReason === "incomplete_subtasks") return "subtasksNotDone";
    if (parentGateRefusalFromError(error) === "active_subtasks") {
        return "subtasksActive";
    }
    if (epicRefusalFromError(error) === "archived_task") return "archived";
    const code =
        typeof error === "object" && error !== null && "code" in error
            ? error.code
            : undefined;
    return code === FORBIDDEN_CODE ? "forbidden" : "failed";
}
