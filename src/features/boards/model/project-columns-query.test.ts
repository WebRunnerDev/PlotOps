import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { ProjectBoardColumn } from "@/features/boards/model/types";

import { invalidateBoardColumns } from "@/features/boards/model/invalidate-boards";
import { projectColumnsQuery } from "@/features/boards/model/project-columns-query";
import { boardKeys } from "@/features/boards/model/query-keys";

const DEV_TODO: ProjectBoardColumn = {
    boardId: "dev",
    id: "dev-todo",
    isDone: false,
    name: "To Do",
};
const BUGS_OPEN: ProjectBoardColumn = {
    boardId: "bugs",
    id: "bugs-open",
    isDone: false,
    name: "Open",
};

function fakeProvider() {
    return {
        fetchProjectColumns: vi.fn(async () => [DEV_TODO, BUGS_OPEN]),
    };
}

/** Watches the query `useColumnsByBoardId` runs, as `useQuery` does. */
function watch(
    queryClient: QueryClient,
    options: ReturnType<typeof projectColumnsQuery>
) {
    const observer = new QueryObserver(queryClient, options);
    return observer.subscribe(() => {});
}

describe("projectColumnsQuery", () => {
    it("loads the columns of every Board of a Project with one request", async () => {
        const queryClient = new QueryClient();
        const provider = fakeProvider();

        const unsubscribe = watch(
            queryClient,
            projectColumnsQuery(provider, "project-1")
        );

        await vi.waitFor(() => {
            expect(
                queryClient.getQueryData(boardKeys.projectColumns("project-1"))
            ).toEqual([DEV_TODO, BUGS_OPEN]);
        });
        expect(provider.fetchProjectColumns).toHaveBeenCalledExactlyOnceWith(
            "project-1"
        );
        unsubscribe();
    });

    it("loads nothing without a Project", async () => {
        const queryClient = new QueryClient();
        const provider = fakeProvider();

        const unsubscribe = watch(
            queryClient,
            projectColumnsQuery(provider, "")
        );
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(provider.fetchProjectColumns).not.toHaveBeenCalled();
        unsubscribe();
    });

    it("is marked stale by a column invalidation of its Project", () => {
        const queryClient = new QueryClient();
        const key = boardKeys.projectColumns("project-1");
        queryClient.setQueryData(key, [DEV_TODO]);

        invalidateBoardColumns(queryClient, "project-1");

        expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    });
});
