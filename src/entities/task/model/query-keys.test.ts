import { describe, expect, it } from "vitest";

import { taskKeys } from "./query-keys";

describe("taskKeys.isList", () => {
    it.each([
        [
            "one List query",
            taskKeys.list("p-1", { text: "docs" }, "2026-12-17"),
        ],
        ["every List query of a Project", taskKeys.listAll("p-1")],
    ])("matches the key of %s", (_, queryKey) => {
        expect(taskKeys.isList(queryKey)).toBe(true);
    });

    it.each([
        ["a Board's Tasks", taskKeys.board("p-1", "b-1")],
        ["a Project's Tasks", taskKeys.project("p-1")],
        ["a Task's details", taskKeys.details("p-1", "t-1")],
    ])("does not match the key of %s", (_, queryKey) => {
        expect(taskKeys.isList(queryKey)).toBe(false);
    });
});
