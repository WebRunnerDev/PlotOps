import { describe, expect, it } from "vitest";

import type { ProjectCustomField } from "@/features/custom-fields/model/types";

import { filledFieldsHiddenByTypeChange } from "@/features/custom-fields/lib/hidden-by-type-change";

const repro: ProjectCustomField = {
    appliesTo: ["bug"],
    id: "repro",
    name: "Steps to reproduce",
    position: 1,
    projectId: "p1",
};

describe("filledFieldsHiddenByTypeChange", () => {
    it("lists a filled bug-only field when a Bug becomes a Story", () => {
        const hidden = filledFieldsHiddenByTypeChange({
            description: "",
            draftByFieldId: new Map(),
            fields: [repro],
            from: "bug",
            to: "story",
            valueByFieldId: new Map([["repro", "1. Open the board"]]),
        });

        expect(hidden.map((field) => field.name)).toEqual([
            "Steps to reproduce",
        ]);
    });

    it.each([
        ["an empty value", new Map([["repro", ""]])],
        [
            "a value of only spaces and line breaks",
            new Map([["repro", " \n "]]),
        ],
        ["no stored value", new Map<string, string>()],
    ])("does not list a bug-only field with %s", (_case, valueByFieldId) => {
        const hidden = filledFieldsHiddenByTypeChange({
            description: "",
            draftByFieldId: new Map(),
            fields: [repro],
            from: "bug",
            to: "story",
            valueByFieldId,
        });

        expect(hidden).toEqual([]);
    });

    it.each([
        ["the new type also shows", ["bug", "story"]],
        ["the current type already hides", ["task"]],
    ] as const)("does not list a filled field %s", (_case, appliesTo) => {
        const hidden = filledFieldsHiddenByTypeChange({
            description: "",
            draftByFieldId: new Map(),
            fields: [{ ...repro, appliesTo: [...appliesTo] }],
            from: "bug",
            to: "story",
            valueByFieldId: new Map([["repro", "1. Open the board"]]),
        });

        expect(hidden).toEqual([]);
    });

    it.each([
        [
            "typed into an empty field and not saved yet",
            new Map([["repro", "1. Open the board"]]),
            new Map<string, string>(),
            ["Steps to reproduce"],
        ],
        [
            "cleared in a filled field and not saved yet",
            new Map([["repro", ""]]),
            new Map([["repro", "1. Open the board"]]),
            [],
        ],
        [
            "left untouched in a filled field",
            new Map<string, string>(),
            new Map([["repro", "1. Open the board"]]),
            ["Steps to reproduce"],
        ],
    ])(
        "reads the text the field shows: a value %s",
        (_case, draftByFieldId, valueByFieldId, expected) => {
            const hidden = filledFieldsHiddenByTypeChange({
                description: "",
                draftByFieldId,
                fields: [repro],
                from: "bug",
                to: "story",
                valueByFieldId,
            });

            expect(hidden.map((field) => field.name)).toEqual(expected);
        }
    );

    const bugOnlyDescription: ProjectCustomField = {
        appliesTo: ["bug"],
        id: "desc",
        name: "Description",
        position: 0,
        projectId: "p1",
        systemKey: "description",
    };

    it.each([
        ["text", "<p>Crash on save</p>"],
        ["only an image", '<p><img src="media/1.png" alt=""></p>'],
    ])("lists a bug-only Description holding %s", (_case, description) => {
        const hidden = filledFieldsHiddenByTypeChange({
            description,
            draftByFieldId: new Map(),
            fields: [bugOnlyDescription],
            from: "bug",
            to: "story",
            valueByFieldId: new Map(),
        });

        expect(hidden.map((field) => field.name)).toEqual(["Description"]);
    });

    it.each([
        ["an empty paragraph", "<p></p>"],
        ["nothing", ""],
    ])(
        "does not list a bug-only Description holding %s",
        (_case, description) => {
            const hidden = filledFieldsHiddenByTypeChange({
                description,
                draftByFieldId: new Map(),
                fields: [bugOnlyDescription],
                from: "bug",
                to: "story",
                valueByFieldId: new Map(),
            });

            expect(hidden).toEqual([]);
        }
    );

    it("lists hidden fields in their Project Settings order", () => {
        const hidden = filledFieldsHiddenByTypeChange({
            description: "",
            draftByFieldId: new Map(),
            fields: [
                { ...repro, id: "env", name: "Environment", position: 2 },
                { ...repro, id: "repro", position: 1 },
            ],
            from: "bug",
            to: "story",
            valueByFieldId: new Map([
                ["env", "Firefox 140"],
                ["repro", "1. Open the board"],
            ]),
        });

        expect(hidden.map((field) => field.name)).toEqual([
            "Steps to reproduce",
            "Environment",
        ]);
    });
});
