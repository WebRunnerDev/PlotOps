import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { columnRenameTarget, isColumnNameTaken } from "./column-rename";

const ru = localeTranslator("ru", "board");
const en = localeTranslator("en", "board");

const board = [
    { id: "todo", name: "To Do" },
    { id: "in_progress", name: "In Progress" },
    { id: "in_review", name: "In Review" },
    { id: "done", name: "Done" },
    { id: "col-qa", name: "QA" },
];

describe("isColumnNameTaken", () => {
    it("refuses the name another column shows in the app's language", () => {
        expect(isColumnNameTaken("Готово", "col-qa", board, ru)).toBe(true);
        expect(isColumnNameTaken("  в работе ", "col-qa", board, ru)).toBe(
            true
        );
    });

    it("refuses the name another column stores, whatever the case", () => {
        expect(isColumnNameTaken("done", "col-qa", board, ru)).toBe(true);
        expect(isColumnNameTaken("qa", "todo", board, en)).toBe(true);
    });

    it("lets a column keep or recase its own name", () => {
        expect(isColumnNameTaken("Готово", "done", board, ru)).toBe(false);
        expect(isColumnNameTaken("qa", "col-qa", board, ru)).toBe(false);
    });

    it("allows a name no other column stores or shows", () => {
        expect(isColumnNameTaken("Тестирование", "col-qa", board, ru)).toBe(
            false
        );
        // A renamed default column no longer shows its translated name
        const renamed = board.map((column) =>
            column.id === "done" ? { ...column, name: "Shipped" } : column
        );
        expect(isColumnNameTaken("Готово", "col-qa", renamed, ru)).toBe(false);
    });
});

describe("columnRenameTarget", () => {
    const done = { id: "done", name: "Done" };

    it("saves nothing when the shown name is left as it was", () => {
        expect(columnRenameTarget("Готово", done, ru)).toBeUndefined();
        expect(columnRenameTarget("  Готово ", done, ru)).toBeUndefined();
    });

    it("saves nothing when the stored name is typed back", () => {
        expect(columnRenameTarget("Done", done, ru)).toBeUndefined();
        expect(
            columnRenameTarget("QA", { id: "col-qa", name: "QA" }, ru)
        ).toBeUndefined();
    });

    it("saves nothing for an empty name", () => {
        expect(columnRenameTarget("", done, ru)).toBeUndefined();
        expect(columnRenameTarget("   ", done, ru)).toBeUndefined();
    });

    it("saves other text, trimmed", () => {
        expect(columnRenameTarget(" Выполнено ", done, ru)).toBe("Выполнено");
        expect(columnRenameTarget("done", done, ru)).toBe("done");
        expect(
            columnRenameTarget("Tested", { id: "col-qa", name: "QA" }, en)
        ).toBe("Tested");
    });
});
