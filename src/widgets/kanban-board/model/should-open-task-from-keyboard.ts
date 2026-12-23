export type TaskOpenKeyboardEvent = {
    key: string;
};

/**
 * Space clicks a button on key up, and Firefox does so even when key down
 * was cancelled. The card's open button opens the Task (or picks the card
 * up) on key down, so its Space key up is cancelled: else that click reaches
 * the card and, with another card selected, toggles selection as well. Enter
 * clicks on key down, which the open handler already cancels.
 */
export function shouldCancelOpenKeyUpClick(
    event: TaskOpenKeyboardEvent
): boolean {
    return event.key === " ";
}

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
