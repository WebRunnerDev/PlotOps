import { useMemo, useRef } from "react";

import { keepEqualMapValues } from "@/widgets/kanban-board/lib/keep-equal-map-values";

/**
 * `map`, keeping each value of the last render that the rebuilt map still
 * holds an equal copy of (`keepEqualMapValues`). A memoized card given a
 * value from it renders again only when that value really changed.
 */
export function useKeptMapValues<K, V>(map: ReadonlyMap<K, V>): Map<K, V> {
    const earlier = useRef<ReadonlyMap<K, V>>(new Map());
    return useMemo(() => {
        const kept = keepEqualMapValues(earlier.current, map);
        earlier.current = kept;
        return kept;
    }, [map]);
}
