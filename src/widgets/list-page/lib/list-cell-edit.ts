// A List cell edits one field of one Task the way the Task panel does: the
// same request, so the same Role checks, gates, Activity and Notifications.
// The row changes at once and stays in place, even when the change takes it
// out of the query (`rowMatchesListQuery` tells); the next refresh of the
// List drops it.
import type { TaskAssignee, TaskEstimate, TaskPriority } from "@/entities/task";
import type { ListColumn, ListTask } from "@/features/list";

/** One field's new value, as a List cell sets it. */
export type ListCellEdit =
    | { add: string[]; kind: "labels"; remove: string[] }
    | { assignee: null | TaskAssignee; kind: "assignee" }
    | {
          column: { id: string; isDone: boolean; name: string };
          kind: "status";
      }
    | { deadline: null | string; kind: "deadline" }
    | { estimate: null | TaskEstimate; kind: "estimate" }
    | { kind: "priority"; priority: null | TaskPriority };

/** What the viewer's Role lets them change, as in the Task panel. */
type ListCellPermissions = {
    /** Contributor+: Assignee, Priority, column, Deadline, Labels. */
    canEdit: boolean;
    /** Manager+. */
    canEstimate: boolean;
};

const EDITABLE_COLUMNS: ReadonlySet<ListColumn> = new Set<ListCellEdit["kind"]>(
    ["assignee", "deadline", "estimate", "labels", "priority", "status"]
);

/** The row as it reads once `edit` is saved; `now` is its last change. */
export function editedListRow(
    row: ListTask,
    edit: ListCellEdit,
    now: string
): ListTask {
    const changed = { ...row, updatedAt: now };
    switch (edit.kind) {
        case "assignee": {
            return { ...changed, assignee: edit.assignee ?? undefined };
        }
        case "deadline": {
            return { ...changed, deadline: edit.deadline ?? undefined };
        }
        case "estimate": {
            return { ...changed, estimate: edit.estimate ?? undefined };
        }
        case "labels": {
            return { ...changed, labelIds: nextLabelIds(row.labelIds, edit) };
        }
        case "priority": {
            return { ...changed, priority: edit.priority ?? undefined };
        }
        case "status": {
            return {
                ...changed,
                columnName: edit.column.name,
                isDone: edit.column.isDone,
                status: edit.column.id,
            };
        }
    }
}

/** Whether a List column is one a cell edits (for some rows and Roles). */
export function isListEditableColumn(
    column: ListColumn
): column is ListCellEdit["kind"] {
    return EDITABLE_COLUMNS.has(column);
}

/**
 * Whether the viewer changes this cell in place. The fields and Roles are
 * the Task panel's; an Epic's Estimate is the sum of its Tasks' and an
 * archived Task changes nowhere, so those cells read as before.
 */
export function listCellEditable(
    column: ListColumn,
    task: ListTask,
    permissions: ListCellPermissions
): boolean {
    if (!isListEditableColumn(column) || task.archivedAt !== undefined) {
        return false;
    }
    switch (column) {
        case "assignee":
        case "deadline":
        case "labels":
        case "priority":
        case "status": {
            return permissions.canEdit;
        }
        case "estimate": {
            return permissions.canEstimate && task.type !== "epic";
        }
    }
}

/**
 * The Labels ticked and unticked between the picker's opening (`before`)
 * and its closing (`after`); nothing when they end as they started.
 */
export function listLabelsEdit(
    before: readonly string[],
    after: readonly string[]
): Extract<ListCellEdit, { kind: "labels" }> | undefined {
    const add = after.filter((id) => !before.includes(id));
    const remove = before.filter((id) => !after.includes(id));
    return add.length === 0 && remove.length === 0
        ? undefined
        : { add, kind: "labels", remove };
}

/**
 * A Task's Labels after a Labels edit, from the ones it has now: a Label
 * someone else added or took off meanwhile stays that way.
 */
export function nextLabelIds(
    current: readonly string[],
    edit: Extract<ListCellEdit, { kind: "labels" }>
): string[] {
    const kept = current.filter((id) => !edit.remove.includes(id));
    return [...kept, ...edit.add.filter((id) => !kept.includes(id))];
}

/**
 * The row shown (`current`) with the field `edit` changed put back as it was
 * in `before`: an edit in another cell of the row, saved or on its way,
 * stays.
 */
export function revertedListRow(
    current: ListTask,
    before: ListTask,
    edit: ListCellEdit
): ListTask {
    switch (edit.kind) {
        case "assignee": {
            return { ...current, assignee: before.assignee };
        }
        case "deadline": {
            return { ...current, deadline: before.deadline };
        }
        case "estimate": {
            return { ...current, estimate: before.estimate };
        }
        case "labels": {
            return { ...current, labelIds: before.labelIds };
        }
        case "priority": {
            return { ...current, priority: before.priority };
        }
        case "status": {
            return {
                ...current,
                columnName: before.columnName,
                isDone: before.isDone,
                status: before.status,
            };
        }
    }
}
