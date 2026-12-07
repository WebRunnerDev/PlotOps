import type { FocusEvent } from "react";

type WindowBlurInput = {
    /** `document.activeElement` while the blur runs. */
    activeElement: Element | null;
    /** The field that lost focus. */
    field: Element;
    /** `document.hasFocus()` while the blur runs. */
    hasFocus: boolean;
    /** Where focus went inside the page; null when it went nowhere in it. */
    relatedTarget: EventTarget | null;
};

/** {@link isWindowBlur} for a React blur event, read from `document`. */
export function blurLeftWindow(event: FocusEvent<Element>): boolean {
    return isWindowBlur({
        activeElement: document.activeElement,
        field: event.currentTarget,
        hasFocus: document.hasFocus(),
        relatedTarget: event.relatedTarget,
    });
}

/**
 * The blur came from the browser window losing focus (Alt+Tab, Win+Space's
 * language switcher, a system popup), not from the user leaving the field:
 * focus returns to the same field when the window does. In-page blurs move
 * `activeElement` off the field; a window blur leaves it there (BUG-179).
 */
export function isWindowBlur(input: WindowBlurInput): boolean {
    if (input.relatedTarget !== null) return false;
    return !input.hasFocus || input.activeElement === input.field;
}
