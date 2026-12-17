import { describe, expect, it } from "vitest";

import type { ListTask } from "@/features/list/model/types";

import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    type ListQuery,
} from "./list-query";
import { rowMatchesListQuery } from "./run-list-query";

const TODAY = "2026-12-17";

const ROW: ListTask = {
    assignee: { id: "u-ann", name: "Ann" },
    boardId: "b-1",
    boardName: "Main",
    columnName: "To Do",
    createdAt: "2026-12-01T10:00:00.000Z",
    deadline: "2026-12-20",
    estimate: 3,
    hasOpenBlocker: false,
    hasPr: false,
    id: "t-1",
    isDone: false,
    key: "TASK-1",
    labelIds: ["l-api"],
    priority: "high",
    prMerged: false,
    status: "todo",
    title: "Write the docs",
    type: "task",
    updatedAt: "2026-12-10T10:00:00.000Z",
};

function query(conditions: ListCondition[], text = ""): ListQuery {
    return { ...DEFAULT_LIST_QUERY, conditions, text };
}

describe("rowMatchesListQuery", () => {
    it.each<[string, ListCondition, Partial<ListTask>]>([
        [
            "Assignee is Ann, now Bob",
            { field: "assignee", op: "is", values: ["u-ann"] },
            { assignee: { id: "u-bob", name: "Bob" } },
        ],
        [
            "Priority is High, now Low",
            { field: "priority", op: "is", values: ["high"] },
            { priority: "low" },
        ],
        [
            "column is To Do, now In Review",
            { field: "column", op: "is", values: ["to do"] },
            { columnName: "In Review", status: "review" },
        ],
        [
            "not Done, now in the Done column",
            { field: "done", op: "isNot" },
            { columnName: "Done", isDone: true, status: "done" },
        ],
        [
            "Deadline has a value, now cleared",
            { field: "deadline", op: "isNotEmpty" },
            { deadline: undefined },
        ],
        [
            "Estimate between 1 and 5, now 8",
            { field: "estimate", from: "1", op: "between", to: "5" },
            { estimate: 8 },
        ],
        [
            "Label is api, now taken off",
            { field: "label", op: "is", values: ["l-api"] },
            { labelIds: [] },
        ],
    ])(
        "reads a row as no longer matching once its edit leaves the query: %s",
        (_, condition, edit) => {
            expect(rowMatchesListQuery(ROW, query([condition]), TODAY)).toBe(
                true
            );
            expect(
                rowMatchesListQuery(
                    { ...ROW, ...edit },
                    query([condition]),
                    TODAY
                )
            ).toBe(false);
        }
    );

    it("reads a row whose edit still meets every condition as matching", () => {
        const conditions: ListCondition[] = [
            { field: "priority", op: "is", values: ["high", "low"] },
            { field: "done", op: "isNot" },
        ];
        expect(
            rowMatchesListQuery(
                { ...ROW, priority: "low" },
                query(conditions),
                TODAY
            )
        ).toBe(true);
    });

    it.each<[string, ListQuery]>([
        [
            "a Custom field condition",
            query([{ field: "custom", fieldId: "f-1", op: "isNotEmpty" }]),
        ],
        ["the search text", query([], "found only in the Description")],
    ])("leaves out %s, which a row does not carry", (_, listQuery) => {
        expect(rowMatchesListQuery(ROW, listQuery, TODAY)).toBe(true);
    });
});
