import { describe, expect, it } from "vitest";

import type { BoardColumn } from "@/features/boards/model/types";

import { collectColumnsByBoardId } from "@/features/boards/model/use-columns-by-board-id";

const DEV_TODO: BoardColumn = { id: "dev-todo", isDone: false, name: "To Do" };
const DEV_DONE: BoardColumn = { id: "dev-done", isDone: true, name: "Done" };
const BUGS_OPEN: BoardColumn = { id: "bugs-open", isDone: false, name: "Open" };

describe("collectColumnsByBoardId", () => {
    it("maps each Board to the columns its own request loaded", () => {
        const columnsByBoardId = collectColumnsByBoardId(
            [{ id: "dev" }, { id: "bugs" }],
            [{ data: [DEV_TODO, DEV_DONE] }, { data: [BUGS_OPEN] }]
        );

        expect([...columnsByBoardId]).toEqual([
            ["dev", [DEV_TODO, DEV_DONE]],
            ["bugs", [BUGS_OPEN]],
        ]);
    });

    it("gives a Board whose columns are still loading an empty list", () => {
        const columnsByBoardId = collectColumnsByBoardId(
            [{ id: "dev" }, { id: "bugs" }],
            [{ data: [DEV_TODO] }, { data: undefined }]
        );

        expect(columnsByBoardId.get("bugs")).toEqual([]);
        expect(columnsByBoardId.get("dev")).toEqual([DEV_TODO]);
    });

    it("gives every Board an empty list before its request exists", () => {
        const columnsByBoardId = collectColumnsByBoardId([{ id: "dev" }], []);

        expect([...columnsByBoardId]).toEqual([["dev", []]]);
    });
});
