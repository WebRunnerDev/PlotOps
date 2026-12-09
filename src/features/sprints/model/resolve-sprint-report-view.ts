import {
    type QueryLoad,
    resolveQueryLoadView,
} from "@/shared/lib/query-load-view";

export type SprintReportQueryName = "columns" | "sprints" | "tasks";

/**
 * What the Sprint report page shows from its three queries. Sprint not found
 * only once the Board's Sprints loaded without it: a failed request is a load
 * error with Retry, and `failed` names the requests Retry should refetch.
 * `ready` carries the Sprint, so the page reads it from the view.
 * Loading and errors follow the shared rule in `@/shared/lib/query-load-view`.
 */
export type SprintReportView<TSprint> =
    | { failed: SprintReportQueryName[]; kind: "error" }
    | { kind: "loading" }
    | { kind: "notFound" }
    | { kind: "ready"; sprint: TSprint };

type SprintReportQueries<TSprint> = Record<SprintReportQueryName, QueryLoad> & {
    /** The Sprint from the loaded list of the Board's Sprints, if it is there. */
    sprint: TSprint | undefined;
};

export function resolveSprintReportView<TSprint>(
    queries: SprintReportQueries<TSprint>
): SprintReportView<TSprint> {
    const reportQueries = { columns: queries.columns, tasks: queries.tasks };
    const sprintsLoad = resolveQueryLoadView({ sprints: queries.sprints });
    const allLoad = resolveQueryLoadView({
        sprints: queries.sprints,
        ...reportQueries,
    });
    // Retry refetches every failed request, not just the Sprints.
    if (sprintsLoad.kind === "error" && allLoad.kind === "error") {
        return allLoad;
    }
    if (sprintsLoad.kind !== "ready") return sprintsLoad;
    const { sprint } = queries;
    if (sprint === undefined) return { kind: "notFound" };

    const reportLoad = resolveQueryLoadView(reportQueries);
    if (reportLoad.kind !== "ready") return reportLoad;
    return { kind: "ready", sprint };
}
