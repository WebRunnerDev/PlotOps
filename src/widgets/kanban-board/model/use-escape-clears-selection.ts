import { useEffect, useRef } from "react";

/**
 * Escape anywhere on the page clears the Board's selection, but not the
 * Escape that cancels a drag (TASK-255): set the returned ref's `current`
 * while a drag is on. The listener runs in the capture phase, before
 * dnd-kit's sensors (on the document) cancel the drag and the Board's
 * cancel handler clears the ref.
 */
export function useEscapeClearsSelection(clearSelection: () => void) {
    const dragInProgress = useRef(false);
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !dragInProgress.current) {
                clearSelection();
            }
        };
        globalThis.addEventListener("keydown", onKeyDown, true);
        return () => {
            globalThis.removeEventListener("keydown", onKeyDown, true);
        };
    }, [clearSelection]);
    return dragInProgress;
}
