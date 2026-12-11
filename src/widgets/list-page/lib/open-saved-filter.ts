import type { SavedFilter } from "@/features/list";
import type { QueryLoadView } from "@/shared/lib/query-load-view";

/**
 * The Saved filter the List URL names (`?filter=`), as the page shows it:
 * - `none`: the URL names none, so the URL's own query applies;
 * - `loading` / `failed`: the filters are on their way or failed to load, so
 *   the page holds the List and offers no edit to the query (an edit would
 *   write the URL without the filter);
 * - `missing`: the filters loaded without it (deleted, or someone else's
 *   personal filter);
 * - `open`: the filter.
 */
export type OpenSavedFilter =
    | { filter: SavedFilter; kind: "open" }
    | { kind: "failed" }
    | { kind: "loading" }
    | { kind: "missing" }
    | { kind: "none" };

export function resolveOpenSavedFilter({
    deletingId,
    filterId,
    filters,
    view,
}: {
    /** The filter this page is deleting: gone from the list before the URL drops it. */
    deletingId?: string;
    filterId: string | undefined;
    filters: SavedFilter[] | undefined;
    view: QueryLoadView<"filters">;
}): OpenSavedFilter {
    if (filterId === undefined) return { kind: "none" };
    if (view.kind === "loading") return { kind: "loading" };
    if (view.kind === "error") return { kind: "failed" };
    const filter = filters?.find((item) => item.id === filterId);
    if (filter) return { filter, kind: "open" };
    return filterId === deletingId ? { kind: "none" } : { kind: "missing" };
}
