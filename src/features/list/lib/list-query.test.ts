import { describe, expect, it } from "vitest";

import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    type ListQuery,
    listResultsKey,
    parseListSearch,
    toListRpcArguments,
    toListSearch,
} from "./list-query";

describe("parseListSearch", () => {
    it("reads an empty URL as the default query: not Done, newest first", () => {
        expect(parseListSearch({})).toEqual(DEFAULT_LIST_QUERY);
        expect(DEFAULT_LIST_QUERY.conditions).toEqual([
            { field: "done", op: "isNot" },
        ]);
        expect(DEFAULT_LIST_QUERY.sort).toEqual({
            direction: "desc",
            field: "created",
        });
    });

    it("reads `-` as a query with no conditions", () => {
        expect(parseListSearch({ c: "-" }).conditions).toEqual([]);
    });

    it.each<[string, ListCondition]>([
        [
            "priority:is:high,urgent",
            { field: "priority", op: "is", values: ["high", "urgent"] },
        ],
        ["assignee:isEmpty", { field: "assignee", op: "isEmpty" }],
        ["done:is", { field: "done", op: "is" }],
        [
            "deadline:between:2026-12-01..",
            { field: "deadline", from: "2026-12-01", op: "between" },
        ],
        [
            "estimate:between:3..8",
            { field: "estimate", from: "3", op: "between", to: "8" },
        ],
        ["deadline:overdue", { field: "deadline", op: "overdue" }],
        ["archived:include", { field: "archived", op: "include" }],
        [
            "custom:contains:f1:red%20button",
            {
                field: "custom",
                fieldId: "f1",
                op: "contains",
                text: "red button",
            },
        ],
        [
            "custom:isEmpty:f1",
            { field: "custom", fieldId: "f1", op: "isEmpty" },
        ],
    ])("reads %s", (encoded, condition) => {
        expect(parseListSearch({ c: encoded }).conditions).toEqual([condition]);
    });

    it("reads a column name holding a comma and a colon", () => {
        const query = parseListSearch({
            c: toListSearch({
                ...DEFAULT_LIST_QUERY,
                conditions: [
                    { field: "column", op: "is", values: ["QA: a, b"] },
                ],
            }).c,
        });

        expect(query.conditions).toEqual([
            { field: "column", op: "is", values: ["QA: a, b"] },
        ]);
    });

    it.each([
        ["an unknown field", "mood:is:happy"],
        ["an operator the field does not take", "board:isEmpty"],
        ["a value list with no value", "priority:is:"],
        ["a date that is not YYYY-MM-DD", "deadline:between:tomorrow.."],
        ["a range with neither bound", "created:between:.."],
        ["an Estimate bound that is not a number", "estimate:between:x.."],
        ["a Custom field condition without a field", "custom:isEmpty"],
        ["a contains condition without text", "custom:contains:f1:"],
        ["a field named like an Object member", "constructor:is"],
        ["a field named like an Object method", "toString:is"],
        ["a field named like the prototype", "__proto__:is"],
    ])("drops %s and keeps the rest", (_case, encoded) => {
        expect(
            parseListSearch({ c: `${encoded};done:isNot` }).conditions
        ).toEqual([{ field: "done", op: "isNot" }]);
    });

    it("reads the text, sort and columns", () => {
        const query = parseListSearch({
            cols: "key,title,epic",
            sort: "priority.asc",
            text: "платежи",
        });

        expect(query.text).toBe("платежи");
        expect(query.sort).toEqual({ direction: "asc", field: "priority" });
        expect(query.columns).toEqual(["key", "title", "epic"]);
    });

    it.each([
        ["1", true],
        ["0", false],
        ["yes", false],
    ])("reads comments=%s as searching Comments: %s", (raw, expected) => {
        expect(parseListSearch({ comments: raw }).comments).toBe(expected);
    });

    it("falls back to the default sort and columns when the URL holds unknown ones", () => {
        const query = parseListSearch({ cols: "mood", sort: "mood.up" });

        expect(query.sort).toEqual(DEFAULT_LIST_QUERY.sort);
        expect(query.columns).toEqual(DEFAULT_LIST_QUERY.columns);
    });

    it("keeps the key and title columns even when the URL leaves them out", () => {
        expect(parseListSearch({ cols: "epic" }).columns).toEqual([
            "key",
            "title",
            "epic",
        ]);
    });
});

describe("toListSearch", () => {
    it("writes nothing for the default query", () => {
        expect(toListSearch(DEFAULT_LIST_QUERY)).toEqual({});
    });

    it("writes comments=1 when Comments are searched", () => {
        expect(toListSearch({ ...DEFAULT_LIST_QUERY, comments: true })).toEqual(
            { comments: "1" }
        );
    });

    it("writes `-` for a query with no conditions", () => {
        expect(toListSearch({ ...DEFAULT_LIST_QUERY, conditions: [] })).toEqual(
            { c: "-" }
        );
    });

    it("round-trips a full query through the URL", () => {
        const query = {
            columns: ["key", "title", "sprint"] as const,
            comments: true,
            conditions: [
                { field: "sprint", op: "is", values: ["backlog", "s1"] },
                { field: "created", from: "2026-11-01", op: "between" },
                { field: "custom", fieldId: "f1", op: "contains", text: "a;b" },
            ] satisfies ListCondition[],
            sort: { direction: "asc", field: "deadline" },
            text: "шлюз",
        } as const;

        expect(
            parseListSearch(
                toListSearch({ ...query, columns: [...query.columns] })
            )
        ).toEqual({ ...query, columns: [...query.columns] });
    });
});

describe("listResultsKey", () => {
    it("is the same for queries that differ only in their columns", () => {
        expect(
            listResultsKey({
                ...DEFAULT_LIST_QUERY,
                columns: ["key", "title", "created"],
            })
        ).toEqual(listResultsKey(DEFAULT_LIST_QUERY));
    });

    it.each<[string, Partial<ListQuery>]>([
        ["conditions", { conditions: [] }],
        ["sort", { sort: { direction: "asc", field: "title" } }],
        ["text", { text: "шлюз" }],
    ])("changes with the %s", (_case, change) => {
        expect(
            listResultsKey({ ...DEFAULT_LIST_QUERY, ...change })
        ).not.toEqual(listResultsKey(DEFAULT_LIST_QUERY));
    });

    it("changes when Comments are searched for a text", () => {
        const query = { ...DEFAULT_LIST_QUERY, text: "шлюз" };

        expect(listResultsKey({ ...query, comments: true })).not.toEqual(
            listResultsKey(query)
        );
    });

    it("stays the same when Comments are searched with no text: nothing to search", () => {
        expect(
            listResultsKey({ ...DEFAULT_LIST_QUERY, comments: true, text: " " })
        ).toEqual(listResultsKey({ ...DEFAULT_LIST_QUERY, text: " " }));
    });
});

describe("toListRpcArguments", () => {
    it("sends created and updated days as the instants that bound them in the viewer's time zone", () => {
        const arguments_ = toListRpcArguments(
            {
                ...DEFAULT_LIST_QUERY,
                conditions: [
                    {
                        field: "created",
                        from: "2026-11-04",
                        op: "between",
                        to: "2026-11-10",
                    },
                ],
            },
            "2026-12-10"
        );

        expect(arguments_.p_conditions).toEqual([
            {
                field: "created",
                from: new Date(2026, 10, 4).toISOString(),
                op: "between",
                to: new Date(2026, 10, 11).toISOString(),
            },
        ]);
    });

    it("sends a Custom field condition with the RPC's keys", () => {
        const arguments_ = toListRpcArguments(
            {
                ...DEFAULT_LIST_QUERY,
                conditions: [
                    {
                        field: "custom",
                        fieldId: "f1",
                        op: "contains",
                        text: "red",
                    },
                ],
            },
            "2026-12-10"
        );

        expect(arguments_.p_conditions).toEqual([
            { field: "custom", field_id: "f1", op: "contains", text: "red" },
        ]);
    });

    it("sends the given day, the sort and the trimmed text", () => {
        const arguments_ = toListRpcArguments(
            {
                ...DEFAULT_LIST_QUERY,
                sort: { direction: "asc", field: "title" },
                text: "  шлюз  ",
            },
            "2026-01-05"
        );

        expect(arguments_).toMatchObject({
            p_descending: false,
            p_sort: "title",
            p_text: "шлюз",
            p_today: "2026-01-05",
        });
    });

    it.each([true, false])(
        "sends whether Comments are searched: %s",
        (comments) => {
            expect(
                toListRpcArguments(
                    { ...DEFAULT_LIST_QUERY, comments, text: "шлюз" },
                    "2026-01-05"
                ).p_search_comments
            ).toBe(comments);
        }
    );
});
