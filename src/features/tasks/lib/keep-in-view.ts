/**
 * Centres `element` in its scroll container and keeps it there for
 * `durationMs` while the panel settles: the drawer opens with an animation,
 * and sections above the Comments may finish loading after them and push the
 * Comment down. The viewer's first scroll gesture (wheel, touch, key, pointer)
 * hands the scroll back to them. Returns the stop.
 */
export function keepInView(
    element: HTMLElement,
    durationMs: number
): () => void {
    const center = () => {
        element.scrollIntoView({ behavior: "auto", block: "center" });
    };
    center();

    const scroller = scrollParent(element);
    const observer = new ResizeObserver(center);
    if (scroller) {
        observer.observe(scroller);
        for (const child of scroller.children) observer.observe(child);
    }

    const gestures = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    const stop = () => {
        observer.disconnect();
        globalThis.clearTimeout(timer);
        for (const gesture of gestures) {
            globalThis.removeEventListener(gesture, stop, true);
        }
    };
    const timer = globalThis.setTimeout(stop, durationMs);
    for (const gesture of gestures) {
        globalThis.addEventListener(gesture, stop, {
            capture: true,
            passive: true,
        });
    }
    return stop;
}

/** The nearest ancestor that scrolls vertically. */
function scrollParent(element: HTMLElement): HTMLElement | undefined {
    for (let node = element.parentElement; node; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node);
        if (overflowY === "auto" || overflowY === "scroll") return node;
    }
    return undefined;
}
