import { describe, expect, it } from "vitest";

import { groupTasksByColumnId } from "./group-tasks-by-column-id";

describe("groupTasksByColumnId", () => {
    it("keeps each column's Tasks in the order given", () => {
        const first = { id: "1", status: "todo" };
        const second = { id: "2", status: "done" };
        const third = { id: "3", status: "todo" };

        expect(groupTasksByColumnId([first, second, third])).toEqual(
            new Map([
                ["done", [second]],
                ["todo", [first, third]],
            ])
        );
    });

    it("has no entry for a column without Tasks", () => {
        expect(groupTasksByColumnId([]).has("todo")).toBe(false);
    });
});
