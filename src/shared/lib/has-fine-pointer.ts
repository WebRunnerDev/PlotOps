/**
 * Whether the main pointer is a mouse or trackpad. A text box focuses itself
 * only then: on a touch screen focus opens the keyboard over what the box
 * filters. False where there is no `matchMedia` (prerender, tests).
 */
export function hasFinePointer(): boolean {
    return (
        typeof globalThis.matchMedia === "function" &&
        globalThis.matchMedia("(pointer: fine)").matches
    );
}
