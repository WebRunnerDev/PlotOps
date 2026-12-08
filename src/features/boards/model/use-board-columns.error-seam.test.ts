import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readModel(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

/** The error toast each mutation shows, as `mutation name → locale key`. */
const COLUMN_TOASTS = {
    addColumnMutation: "columns.addFailed",
    deleteColumnMutation: "columns.deleteFailed",
    renameColumnMutation: "columns.renameFailed",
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
        const en = localeTranslator("en", "board");
        const ru = localeTranslator("ru", "board");

        expect(en("columns.addFailed")).toBe("Could not add a status");
        expect(ru("columns.addFailed")).toBe("Не удалось добавить статус");
        expect(en("columns.renameFailed")).toBe("Could not rename this status");
        expect(ru("columns.renameFailed")).toBe(
            "Не удалось переименовать статус"
        );
        expect(en("columns.renameInvalid")).toBe(
            "Status name must be unique and not empty"
        );
        expect(ru("columns.renameInvalid")).toBe(
            "Имя статуса должно быть уникальным и непустым"
        );
        expect(en("columns.setDoneFailed")).toBe(
            "Could not update the Done column"
        );
        expect(ru("columns.setDoneFailed")).toBe(
            "Не удалось обновить колонку Done"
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
