import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { statusReferenceLabel } from "./status-reference-label";

const ru = localeTranslator("ru", "common");

describe("statusReferenceLabel", () => {
    it("shows a default column that kept its default name in the app's language", () => {
        expect(statusReferenceLabel({ id: "done", name: "Done" }, ru)).toBe(
            "Готово"
        );
        expect(
            statusReferenceLabel({ id: "in_progress", name: "In Progress" }, ru)
        ).toBe("В работе");
    });

    it("shows a renamed default column as the user named it", () => {
        expect(statusReferenceLabel({ id: "done", name: "Merged" }, ru)).toBe(
            "Merged"
        );
    });

    it("shows a reference without an id under its stored name", () => {
        expect(statusReferenceLabel({ name: "Done" }, ru)).toBe("Done");
        expect(statusReferenceLabel({ id: 7, name: "To Do" }, ru)).toBe(
            "To Do"
        );
    });

    it("has no label for a reference without a name", () => {
        expect(statusReferenceLabel(undefined, ru)).toBeUndefined();
        expect(statusReferenceLabel(null, ru)).toBeUndefined();
        expect(statusReferenceLabel("done", ru)).toBeUndefined();
        expect(statusReferenceLabel({ id: "done" }, ru)).toBeUndefined();
        expect(
            statusReferenceLabel({ id: "done", name: "" }, ru)
        ).toBeUndefined();
    });
});
