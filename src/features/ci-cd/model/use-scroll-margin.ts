import type { RefObject } from "react";

import { useCallback, useLayoutEffect, useState } from "react";

/**
 * Distance from the top of the scroll container's content to the top of the
 * list. The page owns the scrollbar, so the virtualizer needs this offset to
 * line its window up with the rows that sit below the header and summary.
 */
export function useScrollMargin(
    scroller: HTMLDivElement | undefined,
    listReference: RefObject<HTMLUListElement | null>
): number {
    const [scrollMargin, setScrollMargin] = useState(0);

    const measure = useCallback(() => {
        const list = listReference.current;
        if (!scroller || !list) return;
        const next =
            list.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top +
            scroller.scrollTop;
        // Only a real shift re-renders — otherwise this effect would loop.
        setScrollMargin((current) =>
            Math.abs(current - next) < 1 ? current : next
        );
    }, [listReference, scroller]);

    // Every render: anything above the list (alerts, summary, the live
    // section) can change height and move the list without resizing anything
    // a ResizeObserver watches.
    useLayoutEffect(measure);

    useLayoutEffect(() => {
        if (!scroller || globalThis.ResizeObserver === undefined) return;
        const observer = new ResizeObserver(() => {
            measure();
        });
        observer.observe(scroller);
        return () => {
            observer.disconnect();
        };
    }, [measure, scroller]);

    return scrollMargin;
}
