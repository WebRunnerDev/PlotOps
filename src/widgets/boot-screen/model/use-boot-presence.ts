import { useEffect, useState } from "react";

import {
    type BootCover,
    nextBootCovers,
} from "@/widgets/boot-screen/lib/next-boot-covers";

/** Length of the cover's exit; the `boot-exit` animation in index.css matches it. */
export const BOOT_EXIT_MS = 360;

/**
 * The boot covers to render: the one for `key` while `show`, plus any still
 * playing their exit, removed `BOOT_EXIT_MS` after they started it. Stands in
 * for motion's AnimatePresence, which would bring all of motion into the
 * entry (TASK-220).
 */
export function useBootPresence(
    show: boolean,
    key: string
): readonly BootCover[] {
    const [covers, setCovers] = useState<readonly BootCover[]>(() =>
        show ? [{ exiting: false, key }] : []
    );
    const next = nextBootCovers(covers, show, key);
    if (next !== covers) setCovers(next);

    const exitingKeys = next
        .filter((cover) => cover.exiting)
        .map((cover) => cover.key)
        .join("\n");
    useEffect(() => {
        if (!exitingKeys) return;
        const gone = new Set(exitingKeys.split("\n"));
        const timeoutId = globalThis.setTimeout(() => {
            setCovers((current) =>
                current.filter(
                    (cover) => !(cover.exiting && gone.has(cover.key))
                )
            );
        }, BOOT_EXIT_MS);
        return () => {
            globalThis.clearTimeout(timeoutId);
        };
    }, [exitingKeys]);

    return next;
}
