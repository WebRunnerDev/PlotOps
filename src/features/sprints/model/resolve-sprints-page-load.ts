import {
    type QueryLoad,
    type QueryLoadView,
    resolveQueryLoadView,
} from "@/shared/lib/query-load-view";

type SprintsPageLoad =
    QueryLoadView<SprintsPageQueryName> | { kind: "boardNotFound" };

type SprintsPageQueries = Record<SprintsPageQueryName, QueryLoad> & {
    /** Whether the loaded list of the Project's Boards has this Board. */
    boardFound: boolean;
};

type SprintsPageQueryName = "boards" | "columns" | "sprints" | "tasks";

/**
 * What the Sprints page shows from its queries, by the shared rule in
 * `@/shared/lib/query-load-view`: a request that failed with no data is a
 * load error with Retry (`failed` names what Retry refetches), never an empty
 * page saying No active sprint. Board not found only once the Project's Boards
 * loaded without it, and then even if the Board's own requests failed.
 */
export function resolveSprintsPageLoad(
    queries: SprintsPageQueries
): SprintsPageLoad {
    const boardsLoad = resolveQueryLoadView({ boards: queries.boards });
    if (boardsLoad.kind !== "ready") return boardsLoad;
    if (!queries.boardFound) return { kind: "boardNotFound" };
    return resolveQueryLoadView({
        columns: queries.columns,
        sprints: queries.sprints,
        tasks: queries.tasks,
    });
}
