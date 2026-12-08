import { describe, expect, it } from "vitest";

import type { ProjectCustomField } from "@/features/custom-fields/model/types";

import {
    countCapCustomFields,
    customFieldDisplayName,
    filterCustomFieldsForTaskType,
    isDescriptionCustomField,
    sortCustomFieldsByPosition,
} from "@/features/custom-fields/model/constants";

const fields: ProjectCustomField[] = [
    {
        appliesTo: ["task", "bug", "story"],
        id: "desc",
        name: "Description",
        position: 0,
        projectId: "p1",
        systemKey: "description",
    },
    {
        appliesTo: ["bug"],
        id: "repro",
        name: "Steps to reproduce",
        position: 2,
        projectId: "p1",
    },
    {
        appliesTo: ["task", "story"],
        id: "notes",
        name: "Notes",
        position: 1,
        projectId: "p1",
    },
    {
        appliesTo: ["bug", "story", "task"],
        id: "impact",
        name: "Impact",
        position: 3,
        projectId: "p1",
    },
];

describe("filterCustomFieldsForTaskType", () => {
    it("keeps only definitions that apply to the Task type", () => {
        expect(
            filterCustomFieldsForTaskType(fields, "bug").map(
                (field) => field.id
            )
        ).toEqual(["desc", "repro", "impact"]);
        expect(
            filterCustomFieldsForTaskType(fields, "task").map(
                (field) => field.id
            )
        ).toEqual(["desc", "notes", "impact"]);
    });
});

describe("sortCustomFieldsByPosition", () => {
    it("orders by position then name", () => {
        expect(
            sortCustomFieldsByPosition(fields).map((field) => field.id)
        ).toEqual(["desc", "notes", "repro", "impact"]);
    });
});

describe("system field helpers", () => {
    it("identifies Description and excludes it from the cap", () => {
        expect(isDescriptionCustomField(fields[0]!)).toBe(true);
        expect(countCapCustomFields(fields)).toBe(3);
    });
});

describe("customFieldDisplayName (BUG-310)", () => {
    const description = fields[0]!;
    const notes = fields[2]!;

    it("shows Description's default name in the UI language", () => {
        expect(customFieldDisplayName(description, "Описание")).toBe(
            "Описание"
        );
        expect(
            customFieldDisplayName(
                { ...description, name: "description" },
                "Описание"
            )
        ).toBe("Описание");
    });

    it("keeps the name someone gave Description", () => {
        expect(
            customFieldDisplayName(
                { ...description, name: "Brief" },
                "Описание"
            )
        ).toBe("Brief");
    });

    it("keeps the name of a field that is not Description", () => {
        expect(
            customFieldDisplayName(
                { ...notes, name: "Description" },
                "Описание"
            )
        ).toBe("Description");
    });
});
