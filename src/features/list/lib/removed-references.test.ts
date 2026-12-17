import { describe, expect, it } from "vitest";

import { DEFAULT_LIST_QUERY, type ListCondition } from "./list-query";
import {
    findRemovedReferences,
    type ListLiveReferences,
    withoutRemovedReferences,
} from "./removed-references";

const LIVE: ListLiveReferences = {
    assignee: new Set(["u-anna"]),
    author: new Set(["u-anna"]),
    board: new Set(["b-main"]),
    custom: new Set(["f-plan"]),
    epic: new Set(["e-open"]),
    label: new Set(["l-ui"]),
    sprint: new Set(["s-1"]),
};

describe("findRemovedReferences", () => {
    it.each<[string, ListCondition]>([
        ["a deleted Label", { field: "label", op: "is", values: ["l-gone"] }],
        [
            "a deleted Board",
            { field: "board", op: "isNot", values: ["b-gone"] },
        ],
        ["a deleted Sprint", { field: "sprint", op: "is", values: ["s-gone"] }],
        [
            "an archived or deleted Epic",
            { field: "epic", op: "is", values: ["e-archived"] },
        ],
        [
            "an Assignee who left the Team",
            { field: "assignee", op: "is", values: ["u-left"] },
        ],
        [
            "an Author who left the Team",
            { field: "author", op: "isNot", values: ["u-left"] },
        ],
        [
            "a deleted Custom field",
            { field: "custom", fieldId: "f-gone", op: "isEmpty" },
        ],
    ])("marks a condition naming only %s as not applied", (_, condition) => {
        expect(findRemovedReferences([condition], LIVE)[0]?.whole).toBe(true);
    });

    it("marks only the removed value of a condition that still names a live one", () => {
        const [removed] = findRemovedReferences(
            [{ field: "label", op: "is", values: ["l-ui", "l-gone"] }],
            LIVE
        );
        expect(removed).toEqual({ values: ["l-gone"], whole: false });
    });

    it.each<[string, ListCondition]>([
        ["the Backlog", { field: "sprint", op: "is", values: ["backlog"] }],
        ["no Assignee", { field: "assignee", op: "is", values: ["none"] }],
        ["a column name", { field: "column", op: "is", values: ["Review"] }],
        ["no value", { field: "label", op: "isEmpty" }],
        ["a live Label", { field: "label", op: "is", values: ["l-ui"] }],
    ])("leaves a condition on %s alone", (_, condition) => {
        expect(findRemovedReferences([condition], LIVE)[0]).toBeUndefined();
    });
});

describe("withoutRemovedReferences", () => {
    it("drops conditions that name only removed things and removed values from the rest", () => {
        expect(
            withoutRemovedReferences(
                {
                    ...DEFAULT_LIST_QUERY,
                    conditions: [
                        { field: "done", op: "isNot" },
                        { field: "board", op: "is", values: ["b-gone"] },
                        {
                            field: "label",
                            op: "is",
                            values: ["l-ui", "l-gone"],
                        },
                    ],
                },
                LIVE
            ).conditions
        ).toEqual([
            { field: "done", op: "isNot" },
            { field: "label", op: "is", values: ["l-ui"] },
        ]);
    });

    it("drops a removed condition from its OR group", () => {
        const query = withoutRemovedReferences(
            {
                ...DEFAULT_LIST_QUERY,
                conditions: [
                    { field: "board", op: "is", values: ["b-gone"] },
                    { field: "label", op: "is", values: ["l-ui"] },
                    { field: "done", op: "isNot" },
                    { field: "type", op: "is", values: ["bug"] },
                ],
                where: {
                    items: [
                        { items: [0, 1], join: "and" },
                        { items: [2, 3], join: "and" },
                    ],
                    join: "or",
                },
            },
            LIVE
        );

        expect(query.where).toEqual({
            items: [0, { items: [1, 2], join: "and" }],
            join: "or",
        });
    });
});
