// Rule: a section fed by a query shows its loading and error state; it never
// renders `[]` (or an empty entry of a Map) in their place, and offers no
// action that needs the data while it loads. `useColumnsByBoardId` still reads
// loading as `[]` (TASK-322).
// Rule: the loading state speaks: `role="status"` around `sr-only` text, not
// `aria-label` on an element without text or `aria-busy`, which holds what
// screen readers would announce.
/**
 * Whether a page's queries have loaded, failed or are still on their way: the
 * one rule for "error without data". Pages pass each query as a `QueryLoad`
 * and branch on the view, not on `isLoading`. A `QueryLoad` comes from one
 * place only: `toQueryLoad` for a TanStack query result, or the `load` that a
 * hook wrapping a query returns (`useBoardColumns`, `useBoardTasks`). Never
 * build one by hand: `hasData: tasks.length > 0` keeps an empty Board loading.
 *
 * - Failed with no data: an error with Retry, naming the failed queries.
 * - No data and no error: still loading. This also covers a fetch paused while
 *   offline, where TanStack's `isLoading` is false and the page used to render
 *   as if the data were empty.
 * - A failed refetch over earlier data keeps that data on screen.
 */
export type QueryLoad = {
    hasData: boolean;
    isError: boolean;
};

export type QueryLoadView<TName extends string> =
    | { failed: TName[]; kind: "error" }
    | { kind: "loading" }
    | { kind: "ready" };

/** Failed with nothing to show: replace the content with an error state. */
export function isBlockingQueryFailure(query: QueryLoad): boolean {
    return query.isError && !query.hasData;
}

/** Neither data nor an error yet (also a fetch paused offline): still loading. */
export function isWaitingQuery(query: QueryLoad): boolean {
    return !query.hasData && !query.isError;
}

/**
 * Any query failed with no data → `error` with those queries (in the order
 * given), else any still waiting → `loading`, else `ready`.
 */
export function resolveQueryLoadView<TName extends string>(
    queries: Record<TName, QueryLoad>
): QueryLoadView<TName> {
    const names = Object.keys(queries) as TName[];
    const failed = names.filter((name) =>
        isBlockingQueryFailure(queries[name])
    );
    if (failed.length > 0) return { failed, kind: "error" };
    const waiting = names.some((name) => isWaitingQuery(queries[name]));
    return waiting ? { kind: "loading" } : { kind: "ready" };
}

/**
 * A TanStack query result as a `QueryLoad`. Any data counts, an empty list or
 * `null` included; only `undefined` means none yet.
 */
export function toQueryLoad(query: {
    data: unknown;
    isError: boolean;
}): QueryLoad {
    return { hasData: query.data !== undefined, isError: query.isError };
}
