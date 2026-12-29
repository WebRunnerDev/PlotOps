import type { Row, RowSelectionState } from "@tanstack/react-table";

import { useDraggable } from "@dnd-kit/core";

import type { Task } from "@/entities/task";

import { KEYBOARD_DRAG_HANDLE_ATTRIBUTE } from "@/shared/lib/keyboard-drag";

/** Set on a Backlog row and its narrow-screen card: the Task's id. */
export const BACKLOG_TASK_ID_ATTRIBUTE = "data-backlog-task-id";

/** What a Backlog row's drag carries: every selected Task when it is one. */
export type BacklogTaskDragData = {
    sourceContainerId: string;
    taskId: string;
    taskIds: string[];
    tasks: Task[];
    type: "backlog-task";
};

/**
 * Focuses the keyboard drag handle (the title button) of a Task's Backlog
 * row, or of its card on a narrow screen, whichever is shown. A row moved
 * into another Sprint is rendered anew there, after the move is saved, so
 * the focus it had is gone by then (TASK-255).
 */
export function focusBacklogTaskHandle(taskId: string): void {
    const handles = document.querySelectorAll<HTMLElement>(
        `[${CSS.escape(BACKLOG_TASK_ID_ATTRIBUTE)}="${CSS.escape(taskId)}"] [${CSS.escape(KEYBOARD_DRAG_HANDLE_ATTRIBUTE)}]`
    );
    [...handles].find((handle) => handle.getClientRects().length > 0)?.focus();
}

/**
 * Makes a Backlog row (or its narrow-screen card) draggable for a Manager:
 * with the row selected, the drag moves every selected row.
 */
export function useBacklogTaskDrag({
    canManage,
    containerId,
    draggableId,
    row,
    rowSelection,
}: {
    canManage: boolean;
    containerId: string;
    /** The row's Task id; the narrow-screen card's own (`backlogCardDragId`). */
    draggableId: string;
    row: Row<Task>;
    rowSelection: RowSelectionState;
}) {
    const isSelected = row.getIsSelected();
    const canDrag = canManage;
    const selectedIds = Object.keys(rowSelection).filter(
        (id) => rowSelection[id]
    );
    const dragTaskIds =
        isSelected && selectedIds.length > 0 ? selectedIds : [row.id];
    // dnd-kit's `attributes` (role="button", tabIndex) are left off: they made
    // each row a focus stop wrapped around the title button (#440). That
    // button is the row's keyboard drag handle instead (TASK-255).
    const { listeners, setNodeRef } = useDraggable({
        data: {
            sourceContainerId: containerId,
            taskId: row.id,
            taskIds: dragTaskIds,
            tasks: [row.original],
            type: "backlog-task",
        } satisfies BacklogTaskDragData,
        disabled: !canDrag,
        id: draggableId,
    });

    return {
        canDrag,
        isSelected,
        listeners,
        setNodeRef,
    };
}
