import { useEffect, useState } from "react";

/**
 * Px from the viewport's top. An entry is current once its top passes this
 * line, so it sits below every entry's `scroll-mt`: a jump lands above it.
 */
const READING_LINE = 120;

/** The entry being read as the page scrolls; the first one until then. */
export function useCurrentEntryId(entryIds: readonly string[]) {
    const [currentId, setCurrentId] = useState(entryIds[0]);
    const idsKey = entryIds.join("\0");

    useEffect(() => {
        const ids = idsKey.split("\0");
        const update = () => {
            const passed = ids.findLast((id) => {
                const top = document
                    .querySelector(`#${CSS.escape(id)}`)
                    ?.getBoundingClientRect().top;
                return top !== undefined && top <= READING_LINE;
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
