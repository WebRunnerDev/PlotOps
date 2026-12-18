import { useEffect, useState } from "react";

/** Length of the cover's exit; the `boot-exit` animation in index.css matches it. */
export const BOOT_EXIT_MS = 360;

/**
 * Keeps the boot cover mounted for its exit once `show` turns false, then
 * unmounts it. Turning `show` back on during the exit keeps it, entering again.
 * Stands in for motion's AnimatePresence, which would bring all of motion
 * into the entry (TASK-220).
 */
export function useBootPresence(show: boolean): {
    exiting: boolean;
    mounted: boolean;
} {
    const [mounted, setMounted] = useState(show);
    if (show && !mounted) setMounted(true);

    useEffect(() => {
        if (show) return;
        const timeoutId = globalThis.setTimeout(() => {
            setMounted(false);
        }, BOOT_EXIT_MS);
        return () => {
            globalThis.clearTimeout(timeoutId);
        };
    }, [show]);

    return { exiting: mounted && !show, mounted: mounted || show };
}
