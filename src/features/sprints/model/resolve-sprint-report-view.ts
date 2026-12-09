/**
 * One query's outcome so far. No data and no error is still loading, which
 * also covers a fetch paused while offline (TanStack's `isLoading` is false
 * then, and the page used to say Sprint not found).
 */
export type SprintReportQuery = {
    hasData: boolean;
    isError: boolean;
};

export type SprintReportQueryName = "columns" | "sprints" | "tasks";

/**
 * What the Sprint report page shows from its three queries. Sprint not found
 * only once the Board's Sprints loaded without it: a failed request is a load
 * error with Retry, and `failed` names the requests Retry should refetch.
 * `ready` carries the Sprint, so the page reads it from the view.
 */
export type SprintReportView<TSprint> =
    | { failed: SprintReportQueryName[]; kind: "error" }
    | { kind: "loading" }
    | { kind: "notFound" }
    | { kind: "ready"; sprint: TSprint };

type SprintReportQueries<TSprint> = Record<
    SprintReportQueryName,
    SprintReportQuery
> & {
    /** The Sprint from the loaded list of the Board's Sprints, if it is there. */
    sprint: TSprint | undefined;
};

export function resolveSprintReportView<TSprint>(
    queries: SprintReportQueries<TSprint>
): SprintReportView<TSprint> {
    if (hasFailed(queries.sprints)) {
        return { failed: ["sprints"], kind: "error" };
    }
    if (isWaiting(queries.sprints)) return { kind: "loading" };
    const { sprint } = queries;
    if (sprint === undefined) return { kind: "notFound" };

    const failed = (["columns", "tasks"] as const).filter((name) =>
        hasFailed(queries[name])
    );
    if (failed.length > 0) return { failed, kind: "error" };
    if (isWaiting(queries.columns) || isWaiting(queries.tasks)) {
        return { kind: "loading" };
    }
    return { kind: "ready", sprint };
}

/** A failed refetch over earlier data keeps that data on screen. */
function hasFailed(query: SprintReportQuery): boolean {
    return query.isError && !query.hasData;
}

function isWaiting(query: SprintReportQuery): boolean {
    return !query.hasData && !query.isError;
}
