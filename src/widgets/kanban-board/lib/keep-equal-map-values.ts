import { shallow } from "zustand/shallow";

/**
 * `next`, with each value that equals the earlier map's value for the same
 * key item by item (an array) or field by field (an object) replaced by that
 * earlier value. The board rebuilds its per-Task maps whenever a Task moves;
 * keeping the old values keeps a memoized card's props the same, so the card
 * does not render again (TASK-209).
 */
export function keepEqualMapValues<K, V>(
    earlier: ReadonlyMap<K, V>,
    next: ReadonlyMap<K, V>
): Map<K, V> {
    const kept = new Map<K, V>();
    for (const [key, value] of next) {
        const earlierValue = earlier.get(key);
        kept.set(
            key,
            earlierValue !== undefined && shallow(earlierValue, value)
                ? earlierValue
                : value
        );
    }
    return kept;
}
