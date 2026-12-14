import { describe, expect, it } from "vitest";

import type { ProjectBoardColumn } from "@/features/boards/model/types";

import { groupColumnsByBoardId } from "@/features/boards/lib/group-columns-by-board-id";

const DEV_TODO: ProjectBoardColumn = {
    boardId: "dev",
    id: "dev-todo",
    isDone: false,
    name: "To Do",
};
const DEV_DONE: ProjectBoardColumn = {
    boardId: "dev",
    id: "dev-done",
    isDone: true,
    name: "Done",
};
const BUGS_OPEN: ProjectBoardColumn = {
    boardId: "bugs",
    id: "bugs-open",
    isDone: false,
    name: "Open",
};

describe("groupColumnsByBoardId", () => {
    it("maps each Board, in the given Board order, to its own columns in read order", () => {
        const columnsByBoardId = groupColumnsByBoardId(
            [{ id: "dev" }, { id: "bugs" }],
            [BUGS_OPEN, DEV_TODO, DEV_DONE]
        );

        expect([...columnsByBoardId]).toEqual([
            [
                "dev",
                [
                    { id: "dev-todo", isDone: false, name: "To Do" },
                    { id: "dev-done", isDone: true, name: "Done" },
                ],
            ],
            ["bugs", [{ id: "bugs-open", isDone: false, name: "Open" }]],
        ]);
    });

    it("gives every Board an empty list while the columns are not loaded", () => {
        const columnsByBoardId = groupColumnsByBoardId([{ id: "dev" }]);

        expect([...columnsByBoardId]).toEqual([["dev", []]]);
    });

    it("leaves out the columns of a Board that is not in the list", () => {
        const columnsByBoardId = groupColumnsByBoardId(
            [{ id: "dev" }],
            [DEV_TODO, BUGS_OPEN]
        );

        expect([...columnsByBoardId.keys()]).toEqual(["dev"]);
    });
});
