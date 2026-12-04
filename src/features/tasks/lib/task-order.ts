/**
 * The orders Task lists keep, over the `tasks` columns they sort by: what
 * the list queries asked the server for before keyset pages (#426), and
 * what Realtime patches keep (#427).
 */
export type TaskOrderColumns = {
    created_at: string;
    id: string;
    position: number;
};

/**
 * Board order: Manual order (`position`), then the oldest Task first, then
 * by id.
 */
export function byManualOrder(
    left: TaskOrderColumns,
    right: TaskOrderColumns
): number {
    return (
        left.position - right.position ||
        compareTimestamps(left.created_at, right.created_at) ||
        compareIds(left.id, right.id)
    );
}

/** Project and Team Tasks order: the newest Task first, then by id. */
export function byNewestFirst(
    left: Pick<TaskOrderColumns, "created_at" | "id">,
    right: Pick<TaskOrderColumns, "created_at" | "id">
): number {
    return (
        compareTimestamps(right.created_at, left.created_at) ||
        compareIds(left.id, right.id)
    );
}

/** Code-unit order: how Postgres orders `uuid` (lowercase hex) keys. */
export function compareIds(left: string, right: string): number {
    if (left === right) return 0;
    return left < right ? -1 : 1;
}

/**
 * Order of two PostgREST timestamps. `Date` stops at milliseconds; within
 * one millisecond the text decides, since PostgREST writes every value of a
 * column with the same offset and trims trailing zeros of the fraction.
 */
export function compareTimestamps(left: string, right: string): number {
    return Date.parse(left) - Date.parse(right) || compareIds(left, right);
}
