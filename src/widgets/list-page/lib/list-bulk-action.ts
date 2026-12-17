// A bulk action on the List goes through each selected Task the way a single
// edit in the Task panel does (same request, same server checks, so Activity
// and Notifications are one per Task): it changes every Task it can and
// lists the rest with a reason. It never rolls the batch back.
import type { TaskEstimate, TaskPriority, TaskStatus } from "@/entities/task";
import type { ListTask } from "@/features/list";

import {
    parentGateRefusalFromError,
    taskDoneRefusalFromError,
} from "@/features/tasks";

/** At most this many Tasks are selected for one bulk action. */
export const LIST_BULK_LIMIT = 50;

/** What a bulk action does to every selected Task. */
export type ListBulkAction =
    | { assigneeId: null | string; kind: "assignee" }
    | { columnName: string; kind: "column" }
    | { estimate: null | TaskEstimate; kind: "estimate" }
    | { kind: "addLabel"; labelId: string }
    | { kind: "archive" }
    | { kind: "priority"; priority: TaskPriority }
    | { kind: "removeLabel"; labelId: string }
    | { kind: "sprint"; sprintId: null | string };

/** The write one Task gets: its own values, as the Task panel sends them. */
export type ListBulkChange =
    | { assigneeId: null | string; kind: "assignee" }
    | { estimate: null | TaskEstimate; kind: "estimate" }
    | { kind: "archive" }
    | { kind: "labels"; labelIds: string[] }
    | { kind: "priority"; priority: TaskPriority }
    | { kind: "sprint"; sprintId: null | string }
    | { kind: "status"; status: TaskStatus };

/** What a bulk action knows of the Project's Boards. */
export type ListBulkContext = {
    /** Each Board's columns, by Board id. */
    columnsByBoardId: ReadonlyMap<
        string,
        ReadonlyArray<{ id: string; name: string }>
    >;
    /** The Board of each Sprint, by Sprint id. */
    sprintBoardIds: ReadonlyMap<string, string>;
};

/** What a bulk action did to the selected Tasks. */
export type ListBulkResult = {
    changed: ListTask[];
    /** In the order the Tasks were given. */
    skipped: Array<{ reason: ListBulkSkipReason; task: ListTask }>;
    /** Already had the value: nothing was sent for them. */
    unchanged: ListTask[];
};

/** Why a selected Task was left as it was. */
export type ListBulkSkipReason =
    | "archived"
    | "epicNoEstimate"
    | "epicNoSprint"
    | "failed"
    | "forbidden"
    | "noColumn"
    | "openBlocker"
    | "sprintOtherBoard"
    | "subtasksActive"
    | "subtasksNotDone";

export type ListBulkStep =
    | { change: ListBulkChange; kind: "change"; task: ListTask }
    | { kind: "skip"; reason: ListBulkSkipReason; task: ListTask }
    | { kind: "unchanged"; task: ListTask };

/**
 * What a bulk action does to each selected Task, in the order given: the
 * write it needs, nothing when the Task already has the value, or why it is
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
 * blocker may have been in the same batch. `onProgress` hears how many writes
 * have finished, refused ones included, out of all planned.
 */
export async function runListBulkAction(
    steps: readonly ListBulkStep[],
    apply: (task: ListTask, change: ListBulkChange) => Promise<unknown>,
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

    const total = writes.length;
    let finished = 0;
    let pending = [
        ...writes.filter((write) => write.task.parentId !== undefined),
        ...writes.filter((write) => write.task.parentId === undefined),
    ];
    while (pending.length > 0) {
        const gated: Array<{
            reason: ListBulkSkipReason;
            write: (typeof writes)[number];
        }> = [];
        for (const write of pending) {
            try {
                await apply(write.task, write.change);
                changed.push(write.task);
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
        if (gated.length === pending.length || gated.length === 0) {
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

/** Refusals another Task of the same batch may lift. */
const GATE_REASONS = new Set<ListBulkSkipReason>([
    "openBlocker",
    "subtasksActive",
    "subtasksNotDone",
]);

const ARCHIVED_ERROR = "Task is archived and cannot be modified";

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
        case "addLabel": {
            return task.labelIds.includes(action.labelId)
                ? unchanged
                : changeOf(task, {
                      kind: "labels",
                      labelIds: [...task.labelIds, action.labelId],
                  });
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
        case "removeLabel": {
            return task.labelIds.includes(action.labelId)
                ? changeOf(task, {
                      kind: "labels",
                      labelIds: task.labelIds.filter(
                          (id) => id !== action.labelId
                      ),
                  })
                : unchanged;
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
    const doneReason = taskDoneRefusalFromError(error);
    if (doneReason === "open_blocker") return "openBlocker";
    if (doneReason === "incomplete_subtasks") return "subtasksNotDone";
    if (parentGateRefusalFromError(error) === "active_subtasks") {
        return "subtasksActive";
    }
    const message = error instanceof Error ? error.message : "";
    if (message.includes(ARCHIVED_ERROR)) return "archived";
    const code =
        typeof error === "object" && error !== null && "code" in error
            ? error.code
            : undefined;
    return code === FORBIDDEN_CODE ? "forbidden" : "failed";
}
