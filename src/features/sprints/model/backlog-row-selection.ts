import type { RowSelectionState } from "@tanstack/react-table";

/**
 * Backlog row selection with modifier keys (BUG-307). Ctrl/⌘ toggles one row;
 * Shift sets every row from the anchor (the last row toggled in the same
 * list) to the target, inclusive, to the target's new state, so a second
 * Shift-click on a selected row clears the range. Rows outside the range,
 * including rows of other Sprint sections, keep their state. Unselected rows
 * are dropped from the state, not kept as `false`, so counts by key stay true.
 */

export function selectRowRange({
    anchorId,
    orderedIds,
    selection,
    targetId,
}: {
    anchorId: string | undefined;
    orderedIds: readonly string[];
    selection: RowSelectionState;
    targetId: string;
}): RowSelectionState {
    const targetIndex = orderedIds.indexOf(targetId);
    if (targetIndex === -1) return selection;
    const anchorIndex =
        anchorId === undefined ? -1 : orderedIds.indexOf(anchorId);
    if (anchorIndex === -1) return toggleRowSelection(selection, targetId);

    const select = selection[targetId] !== true;
    const next = { ...selection };
    const from = Math.min(anchorIndex, targetIndex);
    const to = Math.max(anchorIndex, targetIndex);
    for (const id of orderedIds.slice(from, to + 1)) {
        if (select) next[id] = true;
        else delete next[id];
    }
    return next;
}

export function toggleRowSelection(
    selection: RowSelectionState,
    rowId: string
): RowSelectionState {
    const next = { ...selection };
    if (next[rowId]) delete next[rowId];
    else next[rowId] = true;
    return next;
}
