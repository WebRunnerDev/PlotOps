import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { BoardColumn } from "@/features/boards/model/types";

import { boardColumnsQuery } from "@/features/boards/model/board-columns-query";
import { boardKeys } from "@/features/boards/model/query-keys";

const TODO: BoardColumn = {
    id: "column-todo",
    isDone: false,
    name: "To Do",
};

function fakeProvider(columns: BoardColumn[]) {
    return { fetchBoardColumns: vi.fn(async () => columns) };
}

describe("boardColumnsQuery", () => {
    it("caches a Board's columns under the key the column invalidations use", () => {
        const options = boardColumnsQuery(
            fakeProvider([]),
            "project-1",
            "board-1"
        );

        expect(options.queryKey).toEqual(
            boardKeys.columns("project-1", "board-1")
        );
        expect(options.queryKey).toEqual([
            "boards",
            "columns",
            "project-1",
            "board-1",
        ]);
    });

    it("loads the columns of its own Board from the provider", async () => {
        const provider = fakeProvider([TODO]);
        const queryClient = new QueryClient();

        const columns = await queryClient.fetchQuery(
            boardColumnsQuery(provider, "project-1", "board-1")
        );

        expect(columns).toEqual([TODO]);
        expect(provider.fetchBoardColumns).toHaveBeenCalledExactlyOnceWith(
            "board-1"
        );
        expect(
            queryClient.getQueryData(boardKeys.columns("project-1", "board-1"))
        ).toEqual([TODO]);
    });
});
