import { describe, expect, it } from "vitest";

import { type ListJqlNames, suggestListJql } from "@/features/list";

import { jqlKeyAction, takeJqlSuggestion } from "./list-jql-keys";

const NAMES: ListJqlNames = {
    boards: [],
    columns: [],
    customFields: [],
    epics: [],
    labels: [],
    meId: "u-me",
    parents: [],
    people: [],
    sprints: [],
};

const PRINTED = "done = false ORDER BY created DESC";

const TAB = { ctrlKey: false, key: "Tab", shiftKey: false };

/** The box's list at `caret`, as the editor shows it. */
function list(draft: string, caret: number, byKeyboard: boolean, active = -1) {
    return {
        active,
        byKeyboard,
        draft,
        suggestions: suggestListJql(draft, caret, NAMES),
    };
}

describe("jqlKeyAction: Tab", () => {
    it.each([
        ["at the start", 0],
        ["at the end", PRINTED.length],
    ])(
        "moves focus on from a list that opened on focus, caret %s",
        (_case, caret) => {
            expect(jqlKeyAction(TAB, list(PRINTED, caret, false))).toEqual({
                kind: "pass",
            });
        }
    );

    it("moves focus on when taking would leave the text as it is", () => {
        expect(jqlKeyAction(TAB, list(PRINTED, PRINTED.length, true))).toEqual({
            kind: "pass",
        });
    });

    it("takes the first suggestion of a list opened by typing", () => {
        expect(jqlKeyAction(TAB, list("assig", 5, true))).toEqual({
            index: 0,
            kind: "take",
        });
    });

    it("takes the highlighted suggestion", () => {
        expect(jqlKeyAction(TAB, list("a", 1, true, 1))).toEqual({
            index: 1,
            kind: "take",
        });
    });

    it("moves focus back with Shift+Tab", () => {
        expect(
            jqlKeyAction({ ...TAB, shiftKey: true }, list("assig", 5, true))
        ).toEqual({ kind: "pass" });
    });
});

describe("jqlKeyAction: arrows", () => {
    const multiLine = "type = bug\nAND done = false";

    it.each(["ArrowUp", "ArrowDown"])(
        "leaves %s to the caret in a list that opened on a click",
        (key) => {
            expect(
                jqlKeyAction(
                    { ctrlKey: false, key, shiftKey: false },
                    list(multiLine, 3, false)
                )
            ).toEqual({ kind: "pass" });
        }
    );

    it("moves the highlight down a list opened by typing", () => {
        expect(
            jqlKeyAction(
                { ctrlKey: false, key: "ArrowDown", shiftKey: false },
                list("a", 1, true)
            )
        ).toEqual({ index: 0, kind: "highlight" });
    });

    it("moves the highlight up from the top to the last suggestion", () => {
        expect(
            jqlKeyAction(
                { ctrlKey: false, key: "ArrowUp", shiftKey: false },
                list("a", 1, true, 0)
            )
        ).toEqual({ index: 2, kind: "highlight" });
    });
});

describe("jqlKeyAction: Ctrl+Space", () => {
    it("opens the list for the keyboard", () => {
        expect(
            jqlKeyAction(
                { ctrlKey: true, key: " ", shiftKey: false },
                list(PRINTED, 0, false)
            )
        ).toEqual({ kind: "open" });
    });
});

describe("takeJqlSuggestion", () => {
    it("puts the suggestion in place of the typed start, the caret after it", () => {
        const draft = "assig = me";

        expect(
            takeJqlSuggestion(draft, suggestListJql(draft, 5, NAMES), 0)
        ).toEqual({ caret: 9, draft: "assignee  = me" });
    });

    it("leaves the text as it is when it already holds the suggestion", () => {
        expect(
            takeJqlSuggestion(
                PRINTED,
                suggestListJql(PRINTED, PRINTED.length, NAMES),
                0
            )
        ).toEqual({ caret: PRINTED.length, draft: PRINTED });
    });
});
