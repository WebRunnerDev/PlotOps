/**
 * Drop targets of the Backlog drag: a Sprint, the Backlog itself and an Epic
 * of the Epics panel. Each id starts with `drop:`, so the drag tells them
 * from the rows it moves (`isBacklogDropTargetId`).
 */
export const BACKLOG_DROP_ID = "drop:backlog";

const CARD_DRAG_PREFIX = "card:";

/**
 * Draggable id of a Task's narrow-screen card. Each Task renders as a table
 * row and as a card, one of them hidden by CSS; with one id, dnd-kit keeps the
 * row last mounted, so a drag from the card took its place from the hidden
 * row, at the page's corner, and a keyboard drag found no target (TASK-255).
 */
export function backlogCardDragId(taskId: string) {
    return `${CARD_DRAG_PREFIX}${taskId}`;
}

/** The Task id of a row's or a card's draggable id. */
export function backlogDragTaskId(draggableId: number | string): string {
    const id = String(draggableId);
    return id.startsWith(CARD_DRAG_PREFIX)
        ? id.slice(CARD_DRAG_PREFIX.length)
        : id;
}

const EPIC_DROP_PREFIX = "drop:epic:";

/** Droppable id for an Epic row in the Backlog Epics panel. */
export function epicDropId(epicId: string) {
    return `${EPIC_DROP_PREFIX}${epicId}`;
}

export function isBacklogDropTargetId(id: number | string): boolean {
    return String(id).startsWith("drop:");
}

export function parseDropTarget(
    overId: null | number | string | undefined
): undefined | { kind: "backlog" | "sprint"; sprintId: null | string } {
    if (overId === undefined || overId === null) return undefined;
    const id = String(overId);
    if (id === BACKLOG_DROP_ID) {
        return { kind: "backlog", sprintId: null };
    }
    if (id.startsWith("drop:sprint:")) {
        return { kind: "sprint", sprintId: id.slice("drop:sprint:".length) };
    }
    return undefined;
}

/** Epic id when the drop landed on an Epic row, else undefined. */
export function parseEpicDropTarget(
    overId: null | number | string | undefined
): string | undefined {
    if (overId === undefined || overId === null) return undefined;
    const id = String(overId);
    return id.startsWith(EPIC_DROP_PREFIX)
        ? id.slice(EPIC_DROP_PREFIX.length)
        : undefined;
}

export function sprintDropId(sprintId: string) {
    return `drop:sprint:${sprintId}`;
}
