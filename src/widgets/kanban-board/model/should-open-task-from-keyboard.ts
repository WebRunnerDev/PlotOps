export type TaskOpenKeyboardEvent = {
    key: string;
};

/**
 * Primary open activation for task cards: Enter, and Space on a card that
 * cannot be dragged. On a card that can, Space picks it up for a keyboard
 * drag, as the drag instructions say (TASK-255). Nothing opens mid-drag.
 */
export function shouldOpenTaskFromKeyboard(
    event: TaskOpenKeyboardEvent,
    card: { canDrag: boolean; isDragging: boolean }
): boolean {
    if (card.isDragging) {
        return false;
    }

    return event.key === "Enter" || (event.key === " " && !card.canDrag);
}
