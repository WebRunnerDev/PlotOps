import type { AutoScrollOptions, DragMoveEvent } from "@dnd-kit/core";

import { useMemo, useRef, useState } from "react";

/** How far the pointer moves from where the drag began before auto-scroll. */
const AUTO_SCROLL_DEAD_ZONE_PX = 24;

/**
 * Auto-scroll for a Backlog drag, on only while the pointer is away from
 * where the drag began. dnd-kit scrolls the page while the pointer is in the
 * outer fifth of the viewport and has moved toward that edge at all: a row
 * picked up near the bottom edge, nudged and let go where it was, scrolled
 * the page under a still pointer and dropped into the Sprint below. Turned
 * on for good once the pointer had left, it went on scrolling after the
 * pointer came back to its start spot, as far as the page went (BUG-208).
 * Turning it off also clears dnd-kit's memory of which way the pointer
 * moved, so it scrolls again only on a new move toward the edge.
 *
 * The distance is measured on screen: dnd-kit's `delta` counts the page's
 * scroll too, which is taken off here. The Backlog scrolls the window.
 *
 * Pass `autoScroll` and `onDragMove` to the DndContext; call `reset` when a
 * drag starts, ends or is cancelled.
 */
export function useAutoScrollDeadZone() {
    const [awayFromStart, setAwayFromStart] = useState(false);
    const startScroll = useRef({ x: 0, y: 0 });
    const autoScroll = useMemo<AutoScrollOptions>(
        () => ({ enabled: awayFromStart }),
        [awayFromStart]
    );

    return {
        autoScroll,
        onDragMove: (event: DragMoveEvent) => {
            const moved = Math.hypot(
                event.delta.x - (globalThis.scrollX - startScroll.current.x),
                event.delta.y - (globalThis.scrollY - startScroll.current.y)
            );
            const away = moved > AUTO_SCROLL_DEAD_ZONE_PX;
            if (away !== awayFromStart) setAwayFromStart(away);
        },
        reset: () => {
            startScroll.current = {
                x: globalThis.scrollX,
                y: globalThis.scrollY,
            };
            setAwayFromStart(false);
        },
    };
}
