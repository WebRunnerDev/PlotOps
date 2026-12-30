import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { columnDisplayName } from "./column-display-name";

const ru = localeTranslator("ru", "board");
const en = localeTranslator("en", "board");

describe("columnDisplayName", () => {
    it("shows the four default columns in Russian while they keep their default English name", () => {
        // Red after a new translation? The Notification search has these names
        // in SQL as well: change `notification_column_search_text()` too.
        expect(columnDisplayName({ id: "todo", name: "To Do" }, ru)).toBe(
            "К выполнению"
        );
        expect(
            columnDisplayName({ id: "in_progress", name: "In Progress" }, ru)
        ).toBe("В работе");
        expect(
            columnDisplayName({ id: "in_review", name: "In Review" }, ru)
        ).toBe("На ревью");
        expect(columnDisplayName({ id: "done", name: "Done" }, ru)).toBe(
            "Готово"
        );
    });

    it("keeps the default English names in English", () => {
        expect(columnDisplayName({ id: "todo", name: "To Do" }, en)).toBe(
            "To Do"
        );
        expect(columnDisplayName({ id: "done", name: "Done" }, en)).toBe(
            "Done"
        );
    });

    it("shows a renamed default column as the user named it", () => {
        expect(columnDisplayName({ id: "todo", name: "inbox" }, ru)).toBe(
            "inbox"
        );
        expect(columnDisplayName({ id: "done", name: "Merged" }, ru)).toBe(
            "Merged"
        );
        // Only the exact default name counts: a case or spacing change is a rename
        expect(columnDisplayName({ id: "done", name: "done" }, ru)).toBe(
            "done"
        );
        expect(columnDisplayName({ id: "todo", name: "To Do " }, ru)).toBe(
            "To Do "
        );
    });

    it("shows a column the user added as named, even when the name is a default one", () => {
        expect(columnDisplayName({ id: "qa", name: "Done" }, ru)).toBe("Done");
        expect(
            columnDisplayName({ id: "col-7f3a", name: "In Review" }, ru)
        ).toBe("In Review");
    });

    it("works with a t bound to another namespace", () => {
        expect(
            columnDisplayName(
                { id: "in_progress", name: "In Progress" },
                localeTranslator("ru", "common")
            )
        ).toBe("В работе");
    });
});
