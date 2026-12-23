import { useEffect, useRef } from "react";

/**
 * Escape anywhere on the page clears the Board's selection, but not the
 * Escape that cancels a drag (TASK-255): a drag is on while `dragged` (the
 * dragged card or column) is set. The listener runs in the capture phase,
 * before dnd-kit's sensors (on the document) cancel the drag and the Board
 * clears what is dragged.
 */
export function useEscapeClearsSelection(
    clearSelection: () => void,
    dragged: unknown
): void {
    const dragInProgress = useRef(false);
    useEffect(() => {
        dragInProgress.current = dragged !== undefined;
    }, [dragged]);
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
}
