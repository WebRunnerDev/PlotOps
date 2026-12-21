import {
    type QueryLoad,
    type QueryLoadView,
    resolveQueryLoadView,
} from "@/shared/lib/query-load-view";

/** A request of the Board itself, as against the Project's Boards. */
type BoardQueryName = Exclude<SprintsPageQueryName, "boards">;

type SprintsPageLoad<TName extends BoardQueryName> =
    QueryLoadView<"boards" | TName> | { kind: "boardNotFound" };

type SprintsPageQueryName = "boards" | "columns" | "sprints" | "tasks";

/**
 * What the Sprints page (both tabs) and the Backlog show from their queries,
 * by the shared rule in `@/shared/lib/query-load-view`: a request that failed
 * with no data is a load error with Retry (`failed` names every request Retry
 * refetches), never an empty page saying No active sprint or an empty
 * Backlog. Board not found only once the Project's Boards loaded without it,
 * and then even if the Board's own requests failed. The Board's requests are
 * the ones the view reads: the Flow tab passes only its columns.
 */
export function resolveSprintsPageLoad<
    TQueries extends Partial<Record<BoardQueryName, QueryLoad>>,
>(
    queries: TQueries & {
        /** Whether the loaded list of the Project's Boards has this Board. */
        boardFound: boolean;
        boards: QueryLoad;
    }
): SprintsPageLoad<Extract<keyof TQueries, BoardQueryName>> {
    type TName = Extract<keyof TQueries, BoardQueryName>;
    const { boardFound, boards, ...rest } = queries;
    const boardQueries = rest as unknown as Record<TName, QueryLoad>;
    const boardsLoad = resolveQueryLoadView({ boards });
    // Retry refetches every failed request, not just the Boards.
    if (boardsLoad.kind === "error") {
        return resolveQueryLoadView<"boards" | TName>({
            boards,
            ...boardQueries,
        });
    }
    if (boardsLoad.kind === "loading") return boardsLoad;
    if (!boardFound) return { kind: "boardNotFound" };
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
