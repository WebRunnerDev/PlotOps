import { describe, expect, it } from "vitest";

import {
    DEFAULT_LIST_QUERY,
    type ListJqlNames,
    type ListJqlQuery,
} from "@/features/list";

import { basicSwitch, syncJqlDraft } from "./list-jql-draft";

const NAMES: ListJqlNames = {
    boards: [],
    columns: [],
    customFields: [],
    epics: [],
    labels: [],
    meId: "u-me",
    parents: [],
    people: [{ id: "u-me", name: "Viktor Viewer" }],
    sprints: [],
};

const BUGS: ListJqlQuery = {
    conditions: [{ field: "type", op: "is", values: ["bug"] }],
    sort: DEFAULT_LIST_QUERY.sort,
    text: "",
};
const BUGS_TEXT = "type = bug ORDER BY created DESC";

describe("syncJqlDraft", () => {
    it("shows the new query when the box held the old one as printed", () => {
        expect(
            syncJqlDraft({
                draft: BUGS_TEXT,
                names: NAMES,
                next: {
                    printed: "ORDER BY created DESC",
                    query: { ...BUGS, conditions: [] },
                },
                previous: { printed: BUGS_TEXT, query: BUGS },
            })
        ).toBe("ORDER BY created DESC");
    });

    it("keeps a text that already says the new query, as typed", () => {
        expect(
            syncJqlDraft({
                draft: "TYPE  =  bug",
                names: NAMES,
                next: {
                    printed: BUGS_TEXT,
                    query: BUGS,
                },
                previous: {
                    printed: "ORDER BY created DESC",
                    query: { ...BUGS, conditions: [] },
                },
            })
        ).toBe("TYPE  =  bug");
    });

    it("writes only the new sort into a text still being edited", () => {
        expect(
            syncJqlDraft({
                draft: "type = bug AND pri",
                names: NAMES,
                next: {
                    printed: "type = bug ORDER BY title ASC",
                    query: {
                        ...BUGS,
                        sort: { direction: "asc", field: "title" },
                    },
                },
                previous: { printed: BUGS_TEXT, query: BUGS },
            })
        ).toBe("type = bug AND pri ORDER BY title ASC");
    });

    it("replaces a text being edited when the conditions changed elsewhere (Back, Reset)", () => {
        expect(
            syncJqlDraft({
                draft: "type = bug AND pri",
                names: NAMES,
                next: {
                    printed: "ORDER BY created DESC",
                    query: { ...BUGS, conditions: [] },
                },
                previous: { printed: BUGS_TEXT, query: BUGS },
            })
        ).toBe("ORDER BY created DESC");
    });

    it("shows the query once the names to print it arrive", () => {
        expect(
            syncJqlDraft({
                draft: "",
                names: NAMES,
                next: { printed: BUGS_TEXT, query: BUGS },
                previous: { printed: undefined, query: BUGS },
            })
        ).toBe(BUGS_TEXT);
    });
});

describe("basicSwitch", () => {
    it("switches at once when the text is the query as it runs", () => {
        expect(basicSwitch(BUGS_TEXT, BUGS_TEXT, NAMES)).toEqual({
            kind: "switch",
        });
    });

    it("switches at once when the text says the running query in other spacing", () => {
        expect(basicSwitch("type=bug", BUGS_TEXT, NAMES)).toEqual({
            kind: "switch",
        });
    });

    it("runs an edited text first, then switches", () => {
        expect(basicSwitch("assignee = me", BUGS_TEXT, NAMES)).toEqual({
            apply: {
                conditions: [{ field: "assignee", op: "is", values: ["u-me"] }],
                sort: DEFAULT_LIST_QUERY.sort,
                text: "",
            },
            kind: "switch",
        });
    });

    it("stays when the text does not parse, with the parse error", () => {
        expect(basicSwitch("type =", BUGS_TEXT, NAMES)).toMatchObject({
            error: { code: "end" },
            kind: "blocked",
            reason: "error",
        });
    });

    it("stays when the text holds an OR the chips cannot show", () => {
        expect(
            basicSwitch("type = bug OR assignee = me", BUGS_TEXT, NAMES)
        ).toEqual({ kind: "blocked", reason: "or" });
    });
});
