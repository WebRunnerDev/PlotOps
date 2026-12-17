import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";

/**
 * Which cards of a virtualized column to mount: the visible ones, the overscan
 * and every pinned card (the dragged one, the last focused one) however far it
 * is scrolled away. Unmounting a dragged card ends its drag, and unmounting a
 * focused one drops keyboard focus. A pinned card keeps its neighbours too, so
 * Tab goes on from it. An index of -1 (the card is not in this column) pins
 * nothing.
 */
export function pinnedRangeExtractor(pinnedIndexes: readonly number[]) {
    return (range: Range): number[] => {
        const indexes = new Set(defaultRangeExtractor(range));
        for (const pinned of pinnedIndexes) {
            if (pinned < 0) continue;
            for (const index of [pinned - 1, pinned, pinned + 1]) {
                if (index >= 0 && index < range.count) indexes.add(index);
            }
        }
        return [...indexes].toSorted((left, right) => left - right);
    };
}
