import {
    QueriesObserver,
    type QueriesObserverOptions,
    QueryClient,
    type QueryObserverOptions,
} from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { BoardColumn } from "@/features/boards/model/types";

import { boardKeys } from "@/features/boards/model/query-keys";
import { columnsByBoardIdQueries } from "@/features/boards/model/use-columns-by-board-id";

const DEV_TODO: BoardColumn = { id: "dev-todo", isDone: false, name: "To Do" };
const BUGS_OPEN: BoardColumn = { id: "bugs-open", isDone: false, name: "Open" };

const BOARDS = [{ id: "dev" }, { id: "bugs" }];

type ColumnsList = (BoardColumn[] | undefined)[];

function fakeProvider() {
    const columnsByBoard: Record<string, BoardColumn[]> = {
        bugs: [BUGS_OPEN],
        dev: [DEV_TODO],
    };
    return {
        fetchBoardColumns: vi.fn(
            async (boardId: string) => columnsByBoard[boardId] ?? []
        ),
    };
}

/**
 * The hook's `useQueries` options in the shape `QueriesObserver` takes:
 * `useQueries` infers each query's types, the observer takes them untyped.
 */
function observed(options: ReturnType<typeof columnsByBoardIdQueries>) {
    return options as unknown as QueriesObserverOptions<ColumnsList> & {
        queries: QueryObserverOptions[];
    };
}

/** Watches the queries `useColumnsByBoardId` would, as `useQueries` does. */
function watch(
    queryClient: QueryClient,
    options: ReturnType<typeof columnsByBoardIdQueries>
) {
    const { queries, ...observerOptions } = observed(options);
    const observer = new QueriesObserver(queryClient, queries, observerOptions);
    const unsubscribe = observer.subscribe(() => {});
    return { observer, unsubscribe };
}

describe("columnsByBoardIdQueries", () => {
    it("loads each Board's columns from the provider under boardKeys.columns(projectId, boardId)", async () => {
        const queryClient = new QueryClient();
        const provider = fakeProvider();

        const { unsubscribe } = watch(
            queryClient,
            columnsByBoardIdQueries(provider, "project-1", BOARDS)
        );

        await vi.waitFor(() => {
            expect(
                queryClient.getQueryData(boardKeys.columns("project-1", "dev"))
            ).toEqual([DEV_TODO]);
            expect(
                queryClient.getQueryData(boardKeys.columns("project-1", "bugs"))
            ).toEqual([BUGS_OPEN]);
        });
        expect(provider.fetchBoardColumns).toHaveBeenCalledTimes(2);
        expect(provider.fetchBoardColumns).toHaveBeenCalledWith("dev");
        expect(provider.fetchBoardColumns).toHaveBeenCalledWith("bugs");
        unsubscribe();
    });

    it("gives the same result on a re-render while the columns are unchanged", async () => {
        const queryClient = new QueryClient();
        const provider = fakeProvider();
        const { observer, unsubscribe } = watch(
            queryClient,
            columnsByBoardIdQueries(provider, "project-1", BOARDS)
        );
        await vi.waitFor(() => {
            expect(
                queryClient.getQueryData(boardKeys.columns("project-1", "bugs"))
            ).toEqual([BUGS_OPEN]);
        });

        /** One render of the hook, as `useQueries` reads its result. */
        const render = () => {
            const { queries, ...observerOptions } = observed(
                columnsByBoardIdQueries(provider, "project-1", BOARDS)
            );
            const [, getCombined] = observer.getOptimisticResult(
                queries,
                observerOptions.combine
            );
            observer.setQueries(queries, observerOptions);
            return getCombined();
        };

        expect(render()).toBe(render());
        unsubscribe();
    });

    it("loads nothing without a Project", async () => {
        const queryClient = new QueryClient();
        const provider = fakeProvider();

        const { unsubscribe } = watch(
            queryClient,
            columnsByBoardIdQueries(provider, "", BOARDS)
        );
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(provider.fetchBoardColumns).not.toHaveBeenCalled();
        unsubscribe();
    });
});
