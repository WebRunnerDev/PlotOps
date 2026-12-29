import type { MouseEvent } from "react";

/**
 * Shift-press would select the page's text between the two rows; Firefox
 * selects the table cell on a Ctrl-press (BUG-307).
 */
export function preventModifierTextSelection(event: MouseEvent) {
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
        event.preventDefault();
    }
}

/** Modifier click on a row selects instead of opening the Task. */
export function selectClickMode(
    event: MouseEvent
): "range" | "toggle" | undefined {
    if (event.shiftKey) return "range";
    if (event.ctrlKey || event.metaKey) return "toggle";
    return undefined;
}
