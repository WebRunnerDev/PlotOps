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
 * What the Sprints page and the Backlog show from their queries (the same
 * four requests, so one rule for both), by the shared rule in
 * `@/shared/lib/query-load-view`: a request that failed with no data is a
 * load error with Retry (`failed` names every request Retry refetches), never
 * an empty page saying No active sprint or an empty Backlog. Board not found
 * only once the Project's Boards loaded without it, and then even if the
 * Board's own requests failed.
 */
export function resolveSprintsPageLoad(
    queries: SprintsPageQueries
): SprintsPageLoad {
    const boardQueries = {
        columns: queries.columns,
        sprints: queries.sprints,
        tasks: queries.tasks,
    };
    const boardsLoad = resolveQueryLoadView({ boards: queries.boards });
    // Retry refetches every failed request, not just the Boards.
    if (boardsLoad.kind === "error") {
        return resolveQueryLoadView({
            boards: queries.boards,
            ...boardQueries,
        });
    }
    if (boardsLoad.kind === "loading") return boardsLoad;
    if (!queries.boardFound) return { kind: "boardNotFound" };
    return resolveQueryLoadView(boardQueries);
}

/**
 * The `board` message for a load error, shared by the Sprints page and the
 * Backlog so the same failure reads the same on both: Sprints, then the Board
 * (its columns or Tasks), then the Project's Boards.
 */
export function sprintsPageLoadFailedMessage(
    failed: readonly SprintsPageQueryName[]
): "boardLoadFailed" | "boardsLoadFailed" | "sprints.loadFailed" {
    if (failed.includes("sprints")) return "sprints.loadFailed";
    if (failed.includes("columns") || failed.includes("tasks")) {
        return "boardLoadFailed";
    }
    return "boardsLoadFailed";
}
