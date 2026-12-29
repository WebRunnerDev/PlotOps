import { useEffect, useState } from "react";

/**
 * Px below the place where a jump puts an entry's top (its `scroll-mt`, which
 * grows with the browser's font size). An entry is current from there up.
 */
const READING_SLACK = 40;

/** The entry being read as the page scrolls; the first one until then. */
export function useCurrentEntryId(entryIds: readonly string[]) {
    const [currentId, setCurrentId] = useState(entryIds[0]);
    const idsKey = entryIds.join("\0");

    useEffect(() => {
        const ids = idsKey.split("\0");
        const update = () => {
            const passed = ids.findLast((id) => {
                const entry = document.querySelector(`#${CSS.escape(id)}`);
                if (!entry) return false;

                const landing = Number.parseFloat(
                    getComputedStyle(entry).scrollMarginTop
                );
                return (
                    entry.getBoundingClientRect().top <= landing + READING_SLACK
                );
            });
            setCurrentId(passed ?? ids[0]);
        };

        update();
        window.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        return () => {
            window.removeEventListener("scroll", update);
            window.removeEventListener("resize", update);
        };
    }, [idsKey]);

    return currentId;
}
