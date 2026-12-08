import i18next from "i18next";
import { describe, expect, it } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

import { boardDeleteErrorMessage } from "./board-delete-error";

function translator(lng: "en" | "ru") {
    const instance = i18next.createInstance();
    void instance.init({
        defaultNS: "board",
        initAsync: false,
        lng,
        resources: { en: { board: boardEn }, ru: { board: boardRu } },
    });
    return (key: string) => instance.t(key);
}

/** What PostgREST hands back when a `boards` delete trigger refuses. */
function triggerRefusal(message: string) {
    return { code: "P0001", details: null, hint: null, message };
}

describe("boardDeleteErrorMessage", () => {
    it("explains a Board that got Tasks after the dialog checked, in EN and RU", () => {
        const error = triggerRefusal(
            "Cannot delete a board that still has tasks"
        );

        expect(boardDeleteErrorMessage(translator("en"), error)).toBe(
            "Move all tasks off this board first, then come back to delete it."
        );
        expect(boardDeleteErrorMessage(translator("ru"), error)).toBe(
            "Сначала перенесите все задачи с этой доски, затем возвращайтесь сюда, чтобы удалить её."
        );
    });

    it("explains the Project's last Board, in EN and RU", () => {
        const error = triggerRefusal(
            "Cannot delete the last board in a project"
        );

        expect(boardDeleteErrorMessage(translator("en"), error)).toBe(
            "A project keeps at least one board."
        );
        expect(boardDeleteErrorMessage(translator("ru"), error)).toBe(
            "В проекте должна остаться хотя бы одна доска."
        );
    });

    it("never shows the raw error text for any other failure", () => {
        const network = new TypeError("Failed to fetch");

        expect(boardDeleteErrorMessage(translator("en"), network)).toBe(
            "Could not delete board"
        );
        expect(boardDeleteErrorMessage(translator("ru"), network)).toBe(
            "Не удалось удалить доску"
        );
        expect(boardDeleteErrorMessage(translator("ru"), "boom")).toBe(
            "Не удалось удалить доску"
        );
    });
});
