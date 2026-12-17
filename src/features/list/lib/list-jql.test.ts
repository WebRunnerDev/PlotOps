import { describe, expect, it } from "vitest";

import {
    type ListJqlNames,
    parseListJql,
    printListJql,
    replaceListJqlOrderBy,
    suggestListJql,
} from "./list-jql";
import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    type ListQuery,
} from "./list-query";

const NAMES: ListJqlNames = {
    boards: [
        { id: "b-main", name: "Main" },
        { id: "b-second", name: "Second" },
    ],
    columns: ["To Do", "In Progress", "Done"],
    customFields: [{ id: "f-plan", name: "Test plan" }],
    epics: [{ id: "e-1", key: "DEV-1", title: "Checkout" }],
    labels: [
        { id: "l-fe", name: "frontend" },
        { id: "l-be", name: "back end" },
    ],
    meId: "u-me",
    parents: [{ id: "t-5", key: "DEV-5", title: "Payments" }],
    people: [
        { id: "u-me", name: "Viktor Viewer" },
        { id: "u-anna", name: "Anna Author" },
    ],
    sprints: [
        { id: "s-1", name: "Sprint 1" },
        { id: "s-1b", name: "Sprint 1" },
        { id: "s-2", name: "Sprint 2" },
    ],
};

/** The conditions a text parses into; throws on a parse error. */
function conditionsOf(text: string): ListCondition[] {
    const result = parseListJql(text, NAMES);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    return result.query.conditions;
}

function errorOf(text: string) {
    const result = parseListJql(text, NAMES);
    if (result.ok) throw new Error(`parsed: ${text}`);
    return result.error;
}

/** The text of a query: the default one with `change` made. */
function print(change: Partial<ListQuery>) {
    return printListJql({ ...DEFAULT_LIST_QUERY, ...change }, NAMES);
}

/** Suggestions at the end of the text: the inserts, and what they replace. */
function suggest(text: string) {
    const result = suggestListJql(text, text.length, NAMES);
    return {
        from: result.from,
        inserts: result.items.map((item) => item.insert),
    };
}

describe("parseListJql: one clause", () => {
    it.each<[string, ListCondition]>([
        ["assignee = me", { field: "assignee", op: "is", values: ["u-me"] }],
        [
            'assignee = "Anna Author"',
            { field: "assignee", op: "is", values: ["u-anna"] },
        ],
        [
            "assignee in (me, empty)",
            { field: "assignee", op: "is", values: ["u-me", "none"] },
        ],
        ["assignee is empty", { field: "assignee", op: "isEmpty" }],
        ["assignee = empty", { field: "assignee", op: "isEmpty" }],
        ["author is not empty", { field: "author", op: "isNotEmpty" }],
        ["author != empty", { field: "author", op: "isNotEmpty" }],
        [
            "priority in (high, urgent)",
            { field: "priority", op: "is", values: ["high", "urgent"] },
        ],
        [
            "PRIORITY NOT IN (low)",
            { field: "priority", op: "isNot", values: ["low"] },
        ],
        ["type != bug", { field: "type", op: "isNot", values: ["bug"] }],
        ['board = "Main"', { field: "board", op: "is", values: ["b-main"] }],
        [
            'column in ("in progress", Done)',
            { field: "column", op: "is", values: ["In Progress", "Done"] },
        ],
        ["label = frontend", { field: "label", op: "is", values: ["l-fe"] }],
        ['label = "back end"', { field: "label", op: "is", values: ["l-be"] }],
        ["epic = DEV-1", { field: "epic", op: "is", values: ["e-1"] }],
        ['epic = "checkout"', { field: "epic", op: "is", values: ["e-1"] }],
        ["parent = dev-5", { field: "parent", op: "is", values: ["t-5"] }],
        ["parent is empty", { field: "parent", op: "isEmpty" }],
        [
            'sprint = "Sprint 1"',
            { field: "sprint", op: "is", values: ["s-1", "s-1b"] },
        ],
        [
            "sprint in (backlog, 'Sprint 2')",
            { field: "sprint", op: "is", values: ["backlog", "s-2"] },
        ],
        ["done = false", { field: "done", op: "isNot" }],
        ["done != false", { field: "done", op: "is" }],
        ["blocked = true", { field: "blocked", op: "is" }],
        ["hasPr = true", { field: "hasPr", op: "is" }],
        ["prmerged = false", { field: "prMerged", op: "isNot" }],
        ["archived = include", { field: "archived", op: "include" }],
        ["deadline = overdue", { field: "deadline", op: "overdue" }],
        [
            "deadline >= 2026-12-01",
            { field: "deadline", from: "2026-12-01", op: "between" },
        ],
        [
            "deadline > 2026-12-31",
            { field: "deadline", from: "2027-01-01", op: "between" },
        ],
        [
            'created <= "2026-03-01"',
            { field: "created", op: "between", to: "2026-03-01" },
        ],
        [
            "updated < 2026-03-01",
            { field: "updated", op: "between", to: "2026-02-28" },
        ],
        [
            "deadline = 2026-12-24",
            {
                field: "deadline",
                from: "2026-12-24",
                op: "between",
                to: "2026-12-24",
            },
        ],
        ["deadline is empty", { field: "deadline", op: "isEmpty" }],
        ["estimate > 3", { field: "estimate", from: "4", op: "between" }],
        [
            "estimate = 5",
            { field: "estimate", from: "5", op: "between", to: "5" },
        ],
        ["estimate is not empty", { field: "estimate", op: "isNotEmpty" }],
        [
            '"Test plan" ~ "red button"',
            {
                field: "custom",
                fieldId: "f-plan",
                op: "contains",
                text: "red button",
            },
        ],
        [
            '"test plan" is empty',
            { field: "custom", fieldId: "f-plan", op: "isEmpty" },
        ],
    ])("reads %s", (text, condition) => {
        expect(conditionsOf(text)).toEqual([condition]);
    });

    it("reads the text clause as the query's text, not a condition", () => {
        const result = parseListJql(
            String.raw`text ~ "логин \"входа\""`,
            NAMES
        );

        expect(result).toEqual({
            ok: true,
            query: {
                conditions: [],
                sort: DEFAULT_LIST_QUERY.sort,
                text: 'логин "входа"',
            },
        });
    });

    it("reads an empty text as no conditions, sorted by default", () => {
        expect(parseListJql("  ", NAMES)).toEqual({
            ok: true,
            query: {
                conditions: [],
                sort: DEFAULT_LIST_QUERY.sort,
                text: "",
            },
        });
    });
});

describe("parseListJql: AND, OR, brackets and ORDER BY", () => {
    it("joins clauses by AND into the flat list the chips show", () => {
        const result = parseListJql(
            'assignee = me AND priority in (high, urgent) AND text ~ "логин"',
            NAMES
        );

        expect(result).toEqual({
            ok: true,
            query: {
                conditions: [
                    { field: "assignee", op: "is", values: ["u-me"] },
                    {
                        field: "priority",
                        op: "is",
                        values: ["high", "urgent"],
                    },
                ],
                sort: DEFAULT_LIST_QUERY.sort,
                text: "логин",
            },
        });
    });

    it("reads brackets that hold only AND as the flat list", () => {
        const result = parseListJql(
            "(assignee = me AND type = bug) AND done = false",
            NAMES
        );

        expect(result.ok && result.query.where).toBeUndefined();
        expect(result.ok && result.query.conditions).toHaveLength(3);
    });

    it("binds AND tighter than OR", () => {
        const result = parseListJql(
            "type = bug OR type = story AND done = false",
            NAMES
        );

        expect(result.ok && result.query.where).toEqual({
            items: [0, { items: [1, 2], join: "and" }],
            join: "or",
        });
    });

    it("reads brackets around an OR as a group", () => {
        const result = parseListJql(
            '(type = bug OR text ~ "шлюз") AND done = false',
            NAMES
        );

        expect(result.ok && result.query.where).toEqual({
            items: [{ items: [0, "text"], join: "or" }, 1],
            join: "and",
        });
        expect(result.ok && result.query.text).toBe("шлюз");
    });

    it.each([
        ["ORDER BY priority DESC", { direction: "desc", field: "priority" }],
        ["order by title", { direction: "asc", field: "title" }],
        [
            "done = false ORDER BY column asc",
            { direction: "asc", field: "status" },
        ],
        ["ORDER BY label DESC", { direction: "desc", field: "labels" }],
    ])("reads %s as the sort", (text, sort) => {
        const result = parseListJql(text, NAMES);

        expect(result.ok && result.query.sort).toEqual(sort);
    });
});

describe("parseListJql: errors", () => {
    it.each([
        ["assignee", "end", { expected: "operator" }],
        ["assignee =", "end", { expected: "value" }],
        ["assignee = me AND", "end", { expected: "field" }],
        ["assignee = me me", "unexpected", { expected: "join", found: "me" }],
        ["(type = bug", "end", { expected: "closeBracket" }],
        ["type in (bug", "end", { expected: "listNext" }],
        ["ORDER priority", "unexpected", { expected: "by", found: "priority" }],
        ["mood = happy", "unknownField", { field: "mood" }],
        [
            "board is empty",
            "operator",
            { allowed: "=, !=, in, not in", field: "board", operator: "is" },
        ],
        [
            "text = login",
            "operator",
            { allowed: "~", field: "text", operator: "=" },
        ],
        [
            "label = backend",
            "unknownValue",
            { field: "label", value: "backend" },
        ],
        ['assignee = "me"', "unknownValue", { field: "assignee", value: "me" }],
        [
            'parent = "Paymnts"',
            "unknownValue",
            { field: "parent", value: "Paymnts" },
        ],
        ["column = Old", "unknownValue", { field: "column", value: "Old" }],
        ["author in (me, empty)", "noEmpty", { field: "author" }],
        ["deadline > 2026-02-30", "date", { value: "2026-02-30" }],
        ["estimate < 0", "number", { value: "0" }],
        ["done = maybe", "flag", { field: "done", value: "maybe" }],
        ['text ~ "a" AND text ~ "b"', "twoTexts", {}],
        ['text ~ " "', "emptyText", {}],
        ["archived = include OR type = bug", "archivedInOr", {}],
        ["ORDER BY mood", "sortField", { value: "mood" }],
        ['label = "front', "unclosedQuote", {}],
        ["type = bug & done = false", "character", { found: "&" }],
    ])("explains %s", (text, code, parameters) => {
        expect(errorOf(text)).toMatchObject({ code, params: parameters });
    });

    it("points at where the error starts", () => {
        expect(errorOf("assignee = me AND mood = happy").at).toBe(18);
    });
});

describe("printListJql", () => {
    it("prints the default query with its sort", () => {
        expect(print({})).toBe("done = false ORDER BY created DESC");
    });

    it("prints the text first, then the conditions joined by AND", () => {
        expect(
            print({
                conditions: [
                    { field: "assignee", op: "is", values: ["u-me", "none"] },
                    { field: "label", op: "isNot", values: ["l-be"] },
                ],
                sort: { direction: "asc", field: "deadline" },
                text: 'say "hi"',
            })
        ).toBe(
            String.raw`text ~ "say \"hi\"" AND assignee IN (me, EMPTY) AND label != "back end" ORDER BY deadline ASC`
        );
    });

    it.each<[ListCondition, string]>([
        [
            { field: "author", op: "is", values: ["u-anna"] },
            'author = "Anna Author"',
        ],
        [{ field: "assignee", op: "isEmpty" }, "assignee IS EMPTY"],
        [{ field: "priority", op: "isNotEmpty" }, "priority IS NOT EMPTY"],
        [
            { field: "priority", op: "isNot", values: ["low", "medium"] },
            "priority NOT IN (low, medium)",
        ],
        [{ field: "board", op: "is", values: ["b-main"] }, 'board = "Main"'],
        [{ field: "column", op: "is", values: ["Done"] }, 'column = "Done"'],
        [{ field: "epic", op: "is", values: ["e-1"] }, "epic = DEV-1"],
        [{ field: "parent", op: "is", values: ["t-5"] }, "parent = DEV-5"],
        [
            { field: "sprint", op: "is", values: ["backlog", "s-2"] },
            'sprint IN (backlog, "Sprint 2")',
        ],
        [
            { field: "sprint", op: "is", values: ["s-1", "s-1b"] },
            'sprint = "Sprint 1"',
        ],
        [{ field: "type", op: "is", values: ["bug"] }, "type = bug"],
        [{ field: "blocked", op: "isNot" }, "blocked = false"],
        [{ field: "prMerged", op: "is" }, "prMerged = true"],
        [{ field: "archived", op: "include" }, "archived = include"],
        [{ field: "deadline", op: "overdue" }, "deadline = overdue"],
        [
            { field: "created", from: "2026-12-01", op: "between" },
            "created >= 2026-12-01",
        ],
        [
            { field: "estimate", from: "3", op: "between", to: "8" },
            "estimate >= 3 AND estimate <= 8",
        ],
        [
            {
                field: "deadline",
                from: "2026-12-24",
                op: "between",
                to: "2026-12-24",
            },
            "deadline = 2026-12-24",
        ],
        [
            { field: "custom", fieldId: "f-plan", op: "contains", text: "red" },
            '"Test plan" ~ "red"',
        ],
        [
            { field: "custom", fieldId: "f-plan", op: "isNotEmpty" },
            '"Test plan" IS NOT EMPTY',
        ],
        [{ field: "label", op: "is", values: ["l-gone"] }, 'label = "l-gone"'],
    ])("prints %j as %s", (condition, text) => {
        expect(
            print({
                conditions: [condition],
                sort: { direction: "asc", field: "key" },
            })
        ).toBe(`${text} ORDER BY key ASC`);
    });

    it("brackets a group and a range inside an OR", () => {
        expect(
            print({
                conditions: [
                    { field: "type", op: "is", values: ["bug"] },
                    { field: "estimate", from: "3", op: "between", to: "8" },
                    { field: "done", op: "isNot" },
                ],
                text: "шлюз",
                where: {
                    items: [{ items: [0, 1, "text"], join: "or" }, 2],
                    join: "and",
                },
            })
        ).toBe(
            '(type = bug OR (estimate >= 3 AND estimate <= 8) OR text ~ "шлюз") AND done = false ORDER BY created DESC'
        );
    });

    it("reads back what it prints", () => {
        const query: ListQuery = {
            ...DEFAULT_LIST_QUERY,
            conditions: [
                { field: "assignee", op: "is", values: ["u-me"] },
                { field: "label", op: "is", values: ["l-fe", "l-be"] },
                { field: "deadline", from: "2026-12-01", op: "between" },
                {
                    field: "custom",
                    fieldId: "f-plan",
                    op: "contains",
                    text: "a",
                },
            ],
            sort: { direction: "desc", field: "updated" },
            text: "логин",
            where: {
                items: [0, { items: [1, 2], join: "and" }, "text", 3],
                join: "or",
            },
        };

        expect(parseListJql(printListJql(query, NAMES), NAMES)).toEqual({
            ok: true,
            query: {
                conditions: query.conditions,
                sort: query.sort,
                text: query.text,
                where: query.where,
            },
        });
    });

    it("refuses a grouping that names a condition the query does not hold", () => {
        expect(() =>
            print({
                conditions: [{ field: "done", op: "isNot" }],
                where: { items: [0, 1], join: "or" },
            })
        ).toThrow(
            "List where names condition 1, which the query does not hold"
        );
    });

    it.each<ListCondition>([
        { field: "column", op: "is", values: ["Old"] },
        {
            field: "parent",
            op: "is",
            values: ["9b2f6c1e-1d4a-4f7e-9c3b-2a5d8e7f6a10"],
        },
        {
            field: "epic",
            op: "isNot",
            values: ["0c7d5e2f-3b1a-4c9d-8e6f-1a2b3c4d5e6f"],
        },
        {
            field: "label",
            op: "is",
            values: ["5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c"],
        },
    ])("reads %j back though no name is known for it", (condition) => {
        const query = { ...DEFAULT_LIST_QUERY, conditions: [condition] };

        expect(parseListJql(printListJql(query, NAMES), NAMES)).toEqual({
            ok: true,
            query: { conditions: [condition], sort: query.sort, text: "" },
        });
    });

    it("reads back the one Sprint of a name two Sprints share", () => {
        const query = {
            ...DEFAULT_LIST_QUERY,
            conditions: [
                { field: "sprint", op: "is", values: ["s-1"] },
            ] satisfies ListCondition[],
        };

        expect(parseListJql(printListJql(query, NAMES), NAMES)).toEqual({
            ok: true,
            query: {
                conditions: [{ field: "sprint", op: "is", values: ["s-1"] }],
                sort: query.sort,
                text: "",
            },
        });
    });

    it.each<ListCondition>([
        { field: "assignee", op: "is", values: ["none"] },
        { field: "assignee", op: "isNot", values: ["none"] },
        { field: "assignee", op: "isEmpty" },
        { field: "assignee", op: "isNotEmpty" },
    ])("reads %j back unchanged", (condition) => {
        const query = { ...DEFAULT_LIST_QUERY, conditions: [condition] };

        expect(parseListJql(printListJql(query, NAMES), NAMES)).toEqual({
            ok: true,
            query: { conditions: [condition], sort: query.sort, text: "" },
        });
    });
});

describe("suggestListJql", () => {
    it("offers every field at the start, Custom fields in quotes, then ORDER BY", () => {
        expect(suggest("")).toEqual({
            from: 0,
            inserts: [
                "assignee ",
                "author ",
                "board ",
                "column ",
                "type ",
                "priority ",
                "label ",
                "epic ",
                "parent ",
                "sprint ",
                "deadline ",
                "created ",
                "updated ",
                "estimate ",
                "done ",
                "blocked ",
                "hasPr ",
                "prMerged ",
                "archived ",
                "text ",
                '"Test plan" ',
                "ORDER BY ",
            ],
        });
    });

    it("offers the fields a typed start matches and replaces it", () => {
        expect(suggest("assignee = me AND pri")).toEqual({
            from: 18,
            inserts: ["priority "],
        });
    });

    it("offers the operators the field takes", () => {
        expect(suggest("board ").inserts).toEqual([
            "= ",
            "!= ",
            "IN (",
            "NOT IN (",
        ]);
    });

    it("offers me, EMPTY and the people's names after an Assignee =", () => {
        expect(suggest("assignee = ").inserts).toEqual([
            "me ",
            "EMPTY ",
            '"Viktor Viewer" ',
            '"Anna Author" ',
        ]);
    });

    it("offers the names a typed start finds, inside the name too", () => {
        expect(suggest('assignee = "auth')).toEqual({
            from: 11,
            inserts: ['"Anna Author" '],
        });
    });

    it("offers each Sprint name once in a list, with the Backlog", () => {
        expect(suggest("sprint in (backlog, ").inserts).toEqual([
            "backlog",
            '"Sprint 1"',
            '"Sprint 2"',
        ]);
    });

    it("offers an Epic by its key, labelled with its title", () => {
        const result = suggestListJql("epic = ", 7, NAMES);

        expect(result.items).toEqual([
            { insert: "EMPTY ", label: "EMPTY" },
            { insert: "DEV-1 ", label: "DEV-1 Checkout" },
        ]);
    });

    it("offers AND, OR and ORDER BY after a clause", () => {
        expect(suggest("type = bug ").inserts).toEqual([
            "AND ",
            "OR ",
            "ORDER BY ",
        ]);
    });

    it("offers every column after ORDER BY", () => {
        expect(suggest("ORDER BY ").inserts).toEqual([
            "key ",
            "title ",
            "type ",
            "status ",
            "board ",
            "priority ",
            "assignee ",
            "author ",
            "deadline ",
            "estimate ",
            "parent ",
            "epic ",
            "sprint ",
            "labels ",
            "created ",
            "updated ",
        ]);
    });

    it("offers the directions after an ORDER BY column", () => {
        expect(suggest("ORDER BY deadline ").inserts).toEqual(["ASC", "DESC"]);
    });

    it("puts a space before an insert that touches the text before it", () => {
        expect(suggest("type =").inserts).toContain(" bug ");
    });

    it("offers nothing after a field it does not know", () => {
        expect(suggest("mood ").inserts).toEqual([]);
    });
});

describe("replaceListJqlOrderBy", () => {
    const byPriority = { direction: "desc", field: "priority" } as const;

    it.each([
        ["type = bug ORDER BY title ASC", "type = bug ORDER BY priority DESC"],
        ["type = bug   ", "type = bug ORDER BY priority DESC"],
        ["", "ORDER BY priority DESC"],
        ["(type = bug", "(type = bug ORDER BY priority DESC"],
        [
            "sprint = order AND type = bug ORDER BY title ASC",
            "sprint = order AND type = bug ORDER BY priority DESC",
        ],
        [
            'label = "order by" ORDER BY title ASC',
            'label = "order by" ORDER BY priority DESC',
        ],
    ])("writes the sort into %j", (text, expected) => {
        expect(replaceListJqlOrderBy(text, byPriority)).toBe(expected);
    });
});
