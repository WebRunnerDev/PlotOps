import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { boardDeleteErrorMessage } from "./board-delete-error";

/** What PostgREST hands back when a `boards` delete trigger refuses. */
function triggerRefusal(message: string) {
    return { code: "P0001", details: null, hint: null, message };
}

describe("boardDeleteErrorMessage", () => {
    it("explains a Board that got Tasks after the dialog checked, in EN and RU", () => {
        const error = triggerRefusal(
            "Cannot delete a board that still has tasks"
        );

        expect(
            boardDeleteErrorMessage(localeTranslator("en", "board"), error)
        ).toBe(
            "Move all tasks off this board first, then come back to delete it."
        );
        expect(
            boardDeleteErrorMessage(localeTranslator("ru", "board"), error)
        ).toBe(
            "Сначала перенесите все задачи с этой доски, затем возвращайтесь сюда, чтобы удалить её."
        );
    });

    it("explains the Project's last Board, in EN and RU", () => {
        const error = triggerRefusal(
            "Cannot delete the last board in a project"
        );

        expect(
            boardDeleteErrorMessage(localeTranslator("en", "board"), error)
        ).toBe(
            "A project keeps at least one board. Create another board first."
        );
        expect(
            boardDeleteErrorMessage(localeTranslator("ru", "board"), error)
        ).toBe(
            "В проекте должна остаться хотя бы одна доска. Сначала создайте другую доску."
        );
    });

    it("never shows the raw error text for any other failure", () => {
        const network = new TypeError("Failed to fetch");

        expect(
            boardDeleteErrorMessage(localeTranslator("en", "board"), network)
        ).toBe("Could not delete board");
        expect(
            boardDeleteErrorMessage(localeTranslator("ru", "board"), network)
        ).toBe("Не удалось удалить доску");
        expect(
            boardDeleteErrorMessage(localeTranslator("ru", "board"), "boom")
        ).toBe("Не удалось удалить доску");
    });
});
