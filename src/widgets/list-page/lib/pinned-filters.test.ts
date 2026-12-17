import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import { resources } from "@/app/locales/resources";
import {
    DEFAULT_LIST_QUERY,
    type ListCondition,
    toListSearch,
} from "@/features/list";

import {
    pickPinnedValues,
    pinnedChipIndexes,
    pinnedConditionIndex,
    pinnedOptions,
    pinnedPickerText,
} from "./pinned-filters";

const NOT_DONE: ListCondition = { field: "done", op: "isNot" };

const i18n = createInstance();
void i18n.init({ initAsync: false, lng: "en", resources });
const t = i18n.getFixedT("en", "board");

const OPTIONS: ListOptions = {
    boardColumns: [],
    boardNames: new Map(),
    columnsByBoardId: new Map(),
    customFields: [],
    jqlNames: {
        boards: [],
        columns: [],
        customFields: [],
        epics: [],
        labels: [],
        parents: [],
        people: [],
        sprints: [],
    },
    live: undefined,
    liveLoad: "ready",
    load: "ready",
    retry: () => {},
    sprints: [],
    values: {},
};

describe("pickPinnedValues", () => {
    it("writes the URL Add condition writes for the same `is` condition, as a new history entry", () => {
        // What Add condition → Priority → High writes: the condition appended.
        const fromMenu: ListCondition[] = [
            NOT_DONE,
            { field: "priority", op: "is", values: ["high"] },
        ];

        const picked = pickPinnedValues([NOT_DONE], "priority", ["high"]);

        expect(
            toListSearch({
                ...DEFAULT_LIST_QUERY,
                conditions: picked.conditions,
            })
        ).toEqual(
            toListSearch({ ...DEFAULT_LIST_QUERY, conditions: fromMenu })
        );
        expect(picked.history).toBe("push");
    });

    it("changes the values of the field's first `is` condition in place", () => {
        const picked = pickPinnedValues(
            [
                { field: "label", op: "is", values: ["l-ui"] },
                NOT_DONE,
                { field: "label", op: "is", values: ["l-api"] },
            ],
            "label",
            ["l-ui", "l-docs"]
        );

        expect(picked).toEqual({
            conditions: [
                { field: "label", op: "is", values: ["l-ui", "l-docs"] },
                NOT_DONE,
                { field: "label", op: "is", values: ["l-api"] },
            ],
            history: "replace",
        });
    });

    it("leaves an `is not` condition on the same field alone and adds an `is` one", () => {
        const isNot: ListCondition = {
            field: "type",
            op: "isNot",
            values: ["bug"],
        };

        expect(pickPinnedValues([isNot], "type", ["story"]).conditions).toEqual(
            [isNot, { field: "type", op: "is", values: ["story"] }]
        );
    });

    it("leaves the query as it was when nothing is ticked and the field has no condition", () => {
        expect(pickPinnedValues([NOT_DONE], "priority", [])).toEqual({
            conditions: [NOT_DONE],
            history: "replace",
        });
    });

    it("removes the condition when its last value is unticked, as a new history entry", () => {
        expect(
            pickPinnedValues(
                [NOT_DONE, { field: "column", op: "is", values: ["Review"] }],
                "column",
                []
            )
        ).toEqual({ conditions: [NOT_DONE], history: "push" });
    });
});

describe("pinnedConditionIndex", () => {
    it.each<[string, ListCondition[], number | undefined]>([
        ["no condition on the field", [NOT_DONE], undefined],
        [
            "only an `is not` condition",
            [{ field: "assignee", op: "isNot", values: ["u-anna"] }],
            undefined,
        ],
        [
            "only an `is empty` condition",
            [{ field: "assignee", op: "isEmpty" }],
            undefined,
        ],
        [
            "an `is` condition after an `is not` one",
            [
                { field: "assignee", op: "isNot", values: ["u-anna"] },
                { field: "assignee", op: "is", values: ["u-olga"] },
            ],
            1,
        ],
    ])("finds the picker's condition with %s", (_, conditions, expected) => {
        expect(pinnedConditionIndex(conditions, "assignee")).toBe(expected);
    });
});

describe("pinnedChipIndexes", () => {
    const conditions: ListCondition[] = [
        NOT_DONE,
        { field: "priority", op: "is", values: ["high"] },
        { field: "priority", op: "is", values: ["low"] },
        { field: "label", op: "is", values: ["l-gone"] },
        { field: "author", op: "is", values: ["u-anna"] },
    ];

    it("leaves out the chip of each pinned condition, and only that one per field", () => {
        expect([...pinnedChipIndexes(conditions, [])]).toEqual([1, 3]);
    });

    it("keeps the chip of a pinned condition that names something gone, so it shows struck", () => {
        const removed = [
            undefined,
            undefined,
            undefined,
            { values: ["l-gone"], whole: true },
        ];
        expect([...pinnedChipIndexes(conditions, removed)]).toEqual([1]);
    });
});

describe("pinnedOptions", () => {
    const people: ListValueOption[] = [
        { label: "Unassigned", value: "none" },
        { label: "Anna Author", value: "u-anna" },
        { label: "Olga Owner", value: "u-olga" },
    ];

    it("lists Me first on Assignee, then the rest without the viewer", () => {
        expect(
            pinnedOptions("assignee", people, { id: "u-olga", label: "Me" })
        ).toEqual([
            { label: "Me", value: "u-olga" },
            { label: "Unassigned", value: "none" },
            { label: "Anna Author", value: "u-anna" },
        ]);
    });

    it("lists another field's values as they are", () => {
        const priorities = [{ label: "High", value: "high" }];
        expect(
            pinnedOptions("priority", priorities, { id: "u-olga", label: "Me" })
        ).toEqual(priorities);
    });
});

describe("pinnedPickerText", () => {
    const choices: ListValueOption[] = [
        { label: "Me", value: "u-olga" },
        { label: "Anna Author", value: "u-anna" },
    ];

    it("names the values it applies by their choices, the viewer as Me", () => {
        expect(
            pinnedPickerText(
                "assignee",
                ["u-olga", "u-anna"],
                choices,
                OPTIONS,
                t
            ).summary
        ).toBe("Assignee: Me, Anna Author");
    });

    it("names a value no choice has as Unknown once the values are loaded", () => {
        expect(
            pinnedPickerText("assignee", ["u-gone"], choices, OPTIONS, t).labels
        ).toEqual(["Unknown"]);
    });

    it("shows an ellipsis, not Unknown, for a value while the values load", () => {
        expect(
            pinnedPickerText(
                "assignee",
                ["u-gone"],
                choices,
                { ...OPTIONS, load: "loading" },
                t
            ).labels
        ).toEqual(["…"]);
    });

    it.each([
        ["assignee", "Assignee"],
        ["column", "Column"],
        ["type", "Task type"],
        ["priority", "Priority"],
        ["label", "Label"],
    ] as const)(
        "names the %s picker %s, as Add condition and the chips name it",
        (field, name) => {
            expect(pinnedPickerText(field, [], [], OPTIONS, t).name).toBe(name);
        }
    );

    it("is named by its field alone while nothing is applied", () => {
        expect(pinnedPickerText("priority", [], [], OPTIONS, t).summary).toBe(
            "Priority"
        );
    });
});
