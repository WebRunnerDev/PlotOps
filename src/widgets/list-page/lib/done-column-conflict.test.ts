import { describe, expect, it } from "vitest";

import type { ListCondition } from "@/features/list";

import { doneColumnConflict } from "./done-column-conflict";

const NOT_DONE: ListCondition = { field: "done", op: "isNot" };

/** Two Boards: "Done" is the Done column of both, "Shipped" only of the second. */
const COLUMNS = [
    { isDone: false, name: "To Do" },
    { isDone: true, name: "Done" },
    { isDone: false, name: "Shipped" },
    { isDone: false, name: "To Do" },
    { isDone: true, name: "Done" },
    { isDone: true, name: "Shipped" },
    { isDone: true, name: "Released" },
];

const columnIs = (...values: string[]): ListCondition => ({
    field: "column",
    op: "is",
    values,
});

describe("doneColumnConflict", () => {
    it.each<[string, ListCondition[], number]>([
        ["a Done column is ticked", [NOT_DONE, columnIs("Done")], 0],
        [
            "two Done columns are ticked before it",
            [columnIs("Done", "Released"), NOT_DONE],
            1,
        ],
        [
            "a Done column is ticked in other case and with spaces",
            [NOT_DONE, columnIs(" done ")],
            0,
        ],
    ])("points at Not Done when %s", (_, conditions, expected) => {
        expect(doneColumnConflict(conditions, COLUMNS)).toBe(expected);
    });

    it.each<[string, ListCondition[]]>([
        [
            "a Done column next to one that is not Done",
            [NOT_DONE, columnIs("Done", "To Do")],
        ],
        [
            "a name that is the Done column of one Board only",
            [NOT_DONE, columnIs("Shipped")],
        ],
        ["a name no Board has", [NOT_DONE, columnIs("Gone")]],
        ["a Done column and no Not Done", [columnIs("Done")]],
        [
            "a Done column under `is not`",
            [NOT_DONE, { field: "column", op: "isNot", values: ["Done"] }],
        ],
        ["a column condition with nothing ticked", [NOT_DONE, columnIs()]],
    ])("finds no conflict with %s", (_, conditions) => {
        expect(doneColumnConflict(conditions, COLUMNS)).toBeUndefined();
    });
});
