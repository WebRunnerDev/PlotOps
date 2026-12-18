import { useLayoutEffect, useMemo, useRef } from "react";

import { keepEqualMapValues } from "@/widgets/kanban-board/lib/keep-equal-map-values";

/**
 * `map`, keeping each value of the last committed render that the rebuilt
 * map still holds an equal copy of (`keepEqualMapValues`). A memoized card
 * given a value from it renders again only when that value really changed.
 *
 * The earlier map is stored at commit, in a layout effect, not during render:
 * a render React throws away (one that suspends, or a discarded concurrent
 * one) would otherwise leave its values as the ones to keep. A layout effect
 * runs in the commit itself, so no later render can read the map before it.
 */
export function useKeptMapValues<K, V>(map: ReadonlyMap<K, V>): Map<K, V> {
    const earlier = useRef<ReadonlyMap<K, V>>(new Map());
    const kept = useMemo(() => keepEqualMapValues(earlier.current, map), [map]);
    useLayoutEffect(() => {
        earlier.current = kept;
    }, [kept]);
    return kept;
}
