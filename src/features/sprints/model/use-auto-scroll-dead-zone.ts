import type { AutoScrollOptions, DragMoveEvent } from "@dnd-kit/core";

import { useMemo, useState } from "react";

/** How far the pointer moves from where the drag began before auto-scroll. */
const AUTO_SCROLL_DEAD_ZONE_PX = 24;

/**
 * Auto-scroll for a Backlog drag that waits until the pointer has left where
 * the drag began. dnd-kit scrolls the page while the pointer is in the outer
 * fifth of the viewport and has moved toward that edge at all: a row picked
 * up near the bottom edge, nudged and let go where it was, scrolled the page
 * under a still pointer and dropped into the Sprint below (BUG-208).
 *
 * Pass `autoScroll` and `onDragMove` to the DndContext; call `reset` when a
 * drag starts, ends or is cancelled.
 */
export function useAutoScrollDeadZone() {
    const [leftDeadZone, setLeftDeadZone] = useState(false);
    const autoScroll = useMemo<AutoScrollOptions>(
        () => ({ enabled: leftDeadZone }),
        [leftDeadZone]
    );

    return {
        autoScroll,
        onDragMove: (event: DragMoveEvent) => {
            if (leftDeadZone) return;
            if (
                Math.hypot(event.delta.x, event.delta.y) >
                AUTO_SCROLL_DEAD_ZONE_PX
            ) {
                setLeftDeadZone(true);
            }
        },
        reset: () => {
            setLeftDeadZone(false);
        },
    };
}
