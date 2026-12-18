/**
 * Whether a drag moves a multi-selection: the dragged card is one of at least
 * two selected cards. With no card dragged (`draggedTaskId` absent) it is not,
 * which is the board's state between drags.
 */
export function isSelectionDrag(input: {
    draggedTaskId: string | undefined;
    selectedIds: ReadonlySet<string>;
}): boolean {
    const { draggedTaskId, selectedIds } = input;
    return (
        draggedTaskId !== undefined &&
        selectedIds.has(draggedTaskId) &&
        selectedIds.size > 1
    );
}

/**
 * When the dragged card is part of a multi-selection, cross-column previews
 * move the whole selection. Dragging an unselected card moves only that card.
 */
export function resolveCrossColumnDragTaskIds(input: {
    activeId: string;
    selectedIds: ReadonlySet<string>;
}): string[] {
    const { activeId, selectedIds } = input;
    if (isSelectionDrag({ draggedTaskId: activeId, selectedIds })) {
        return [...selectedIds];
    }
    return [activeId];
}
