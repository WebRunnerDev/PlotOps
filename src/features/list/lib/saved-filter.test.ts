import { describe, expect, it } from "vitest";

import { AlreadyTakenError } from "@/shared/lib/already-taken-error";

import { DEFAULT_LIST_QUERY, type ListQuery } from "./list-query";
import {
    resolveListView,
    type SavedFilter,
    savedFilterErrorKind,
    savedFilterPermissions,
    type SavedFilterViewer,
    sortSavedFilters,
    toListPageSearch,
    toStoredListSearch,
} from "./saved-filter";

const BLOCKERS: ListQuery = {
    ...DEFAULT_LIST_QUERY,
    conditions: [{ field: "blocked", op: "is" }],
    sort: { direction: "asc", field: "deadline" },
};

const FILTER: SavedFilter = {
    authorId: "u-author",
    id: "f-1",
    name: "Release blockers",
    projectId: "p-1",
    search: {
        c: "blocked:is",
        cols: DEFAULT_LIST_QUERY.columns.join(","),
        sort: "deadline.asc",
    },
    updatedAt: "2026-12-11T10:00:00.000Z",
    visibility: "team",
};

function named(name: string): SavedFilter {
    return { ...FILTER, id: name, name };
}

describe("toStoredListSearch", () => {
    it("writes conditions, sort and columns even when they are the List's default", () => {
        expect(toStoredListSearch(DEFAULT_LIST_QUERY)).toEqual({
            c: "done:isNot",
            cols: "key,title,status,assignee,priority,deadline,parent,board",
            sort: "created.desc",
        });
    });

    it("writes no conditions as `-`", () => {
        expect(
            toStoredListSearch({ ...DEFAULT_LIST_QUERY, conditions: [] }).c
        ).toBe("-");
    });

    it("writes the text and the Comments flag", () => {
        const stored = toStoredListSearch({
            ...DEFAULT_LIST_QUERY,
            comments: true,
            text: "checkout",
        });
        expect(stored.text).toBe("checkout");
        expect(stored.comments).toBe("1");
    });
});

describe("resolveListView", () => {
    it("shows the URL's query when no Saved filter is open", () => {
        expect(resolveListView({ c: "blocked:is" })).toEqual({
            modified: false,
            query: { ...DEFAULT_LIST_QUERY, conditions: BLOCKERS.conditions },
        });
    });

    it("shows the Saved filter's query for a link with only its id", () => {
        expect(resolveListView({ filter: "f-1" }, FILTER)).toEqual({
            modified: false,
            query: BLOCKERS,
        });
    });

    it("shows the URL's own query over the Saved filter's, marked modified", () => {
        const view = resolveListView(
            { ...FILTER.search, filter: "f-1", text: "login" },
            FILTER
        );
        expect(view.query.text).toBe("login");
        expect(view.modified).toBe(true);
    });

    it("does not mark the filter modified when the URL's query equals it", () => {
        expect(
            resolveListView({ ...FILTER.search, filter: "f-1" }, FILTER)
                .modified
        ).toBe(false);
    });
});

describe("toListPageSearch", () => {
    it("writes the query as the List always did when no Saved filter is open", () => {
        expect(toListPageSearch(BLOCKERS)).toEqual({
            c: "blocked:is",
            sort: "deadline.asc",
        });
    });

    it("keeps the Saved filter's id and writes the whole changed query", () => {
        expect(
            toListPageSearch({ ...BLOCKERS, text: "login" }, FILTER)
        ).toEqual({
            ...FILTER.search,
            filter: "f-1",
            text: "login",
        });
    });

    it("leaves only the Saved filter's id when the query is changed back to it", () => {
        expect(toListPageSearch(BLOCKERS, FILTER)).toEqual({ filter: "f-1" });
    });
});

describe("savedFilterPermissions", () => {
    const viewer = (
        role: SavedFilterViewer["role"],
        userId = "u-other"
    ): SavedFilterViewer => ({ role, userId });

    it.each<[SavedFilterViewer["role"], boolean]>([
        ["viewer", false],
        ["contributor", true],
        ["manager", true],
        ["admin", true],
        ["owner", true],
    ])("lets a %s share a filter with the Team: %s", (role, allowed) => {
        expect(savedFilterPermissions(undefined, viewer(role)).canShare).toBe(
            allowed
        );
    });

    it.each<[SavedFilterViewer["role"], boolean]>([
        ["viewer", false],
        ["contributor", false],
        ["manager", true],
        ["admin", true],
        ["owner", true],
    ])(
        "lets a %s who is not the author edit a team filter: %s",
        (role, allowed) => {
            expect(savedFilterPermissions(FILTER, viewer(role)).canEdit).toBe(
                allowed
            );
        }
    );

    it("lets the author who is now a Viewer edit their team filter", () => {
        expect(
            savedFilterPermissions(FILTER, viewer("viewer", "u-author")).canEdit
        ).toBe(true);
    });

    it("lets only the author change who sees a filter", () => {
        expect(
            savedFilterPermissions(FILTER, viewer("manager"))
                .canChangeVisibility
        ).toBe(false);
        expect(
            savedFilterPermissions(FILTER, viewer("contributor", "u-author"))
                .canChangeVisibility
        ).toBe(true);
    });
});

describe("savedFilterErrorKind", () => {
    it.each<[string, object, ReturnType<typeof savedFilterErrorKind>]>([
        ["a taken name", { code: "23505" }, "nameTaken"],
        [
            "a name taken in Guest Mode",
            new AlreadyTakenError("taken"),
            "nameTaken",
        ],
        ["the cap", { code: "P0001", hint: "saved_filters_cap" }, "cap"],
        ["a refused write", { code: "42501" }, "forbidden"],
        ["another P0001", { code: "P0001", hint: "other" }, "other"],
    ])("reads %s", (_, error, kind) => {
        expect(savedFilterErrorKind(error)).toBe(kind);
    });
});

describe("sortSavedFilters", () => {
    it("lists names by the value of their numbers", () => {
        expect(
            sortSavedFilters([
                named("Sprint 11"),
                named("Sprint 3"),
                named("Backlog"),
            ]).map((filter) => filter.name)
        ).toEqual(["Backlog", "Sprint 3", "Sprint 11"]);
    });
});
