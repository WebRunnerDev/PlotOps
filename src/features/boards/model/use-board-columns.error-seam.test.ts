import i18next from "i18next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readModel(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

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

/** The error toast each mutation shows, as `mutation name → locale key`. */
const COLUMN_TOASTS = {
    addColumnMutation: "columns.addFailed",
    deleteColumnMutation: "columns.deleteFailed",
    renameColumnMutation: "columns.renameError",
    reorderColumnsMutation: "columns.reorderFailed",
    setDoneColumnMutation: "columns.setDoneFailed",
} as const;

const BOARD_TOASTS = {
    createMutation: "boards.createFailed",
    updateMutation: "boards.updateFailed",
} as const;

function expectToastKeys(source: string, toasts: Record<string, string>) {
    for (const [mutation, key] of Object.entries(toasts)) {
        const start = source.indexOf(`const ${mutation} = useMutation`);
        expect(start, mutation).toBeGreaterThan(-1);
        const end = source.indexOf("});", start);
        expect(source.slice(start, end), mutation).toContain(
            `toast.error(t("${key}"))`
        );
    }
}

describe("useBoardColumns mutation error seam", () => {
    it("toasts every failed column change through t(), not an English literal", () => {
        const source = readModel("use-board-columns.ts");

        expectToastKeys(source, COLUMN_TOASTS);
        expect(source).not.toMatch(/toast\.error\("/);
    });

    it("toasts a failed Board create or update through t()", () => {
        const source = readModel("use-project-boards.ts");

        expectToastKeys(source, BOARD_TOASTS);
        expect(source).not.toMatch(/toast\.error\("/);
    });

    it("names each failure in EN and RU", () => {
        const en = translator("en");
        const ru = translator("ru");

        expect(en("columns.addFailed")).toBe("Could not add a status");
        expect(ru("columns.addFailed")).toBe("Не удалось добавить статус");
        expect(en("columns.renameError")).toBe("Could not rename this status");
        expect(ru("columns.renameError")).toBe(
            "Не удалось переименовать статус"
        );
        expect(en("columns.setDoneFailed")).toBe(
            "Could not update the Done column"
        );
        expect(ru("columns.setDoneFailed")).toBe(
            "Не удалось обновить Done-колонку"
        );
        expect(en("columns.deleteFailed")).toBe("Could not delete this status");
        expect(ru("columns.deleteFailed")).toBe("Не удалось удалить статус");
        expect(en("columns.reorderFailed")).toBe("Could not reorder statuses");
        expect(ru("columns.reorderFailed")).toBe(
            "Не удалось изменить порядок статусов"
        );
        expect(en("boards.createFailed")).toBe("Could not create board");
        expect(ru("boards.createFailed")).toBe("Не удалось создать доску");
        expect(en("boards.updateFailed")).toBe("Could not update board");
        expect(ru("boards.updateFailed")).toBe("Не удалось обновить доску");
    });
});
