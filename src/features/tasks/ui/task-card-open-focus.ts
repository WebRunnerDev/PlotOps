/**
 * The card's open button is `outline-none`: its focus ring is drawn by the
 * element around the card, which finds the button by this attribute.
 * TaskCard sets the attribute; the board card applies the ring class.
 */
export const TASK_CARD_OPEN_ATTRIBUTE = "data-task-card-open";

/**
 * Ring for the element around a TaskCard while its open button has keyboard
 * focus. Written out in full, not built from TASK_CARD_OPEN_ATTRIBUTE, so
 * Tailwind finds the classes; a test keeps the two in step.
 */
export const TASK_CARD_OPEN_FOCUS_RING_CLASS =
    "has-[[data-task-card-open]:focus-visible]:ring-3 has-[[data-task-card-open]:focus-visible]:ring-inset has-[[data-task-card-open]:focus-visible]:ring-ring/50";
