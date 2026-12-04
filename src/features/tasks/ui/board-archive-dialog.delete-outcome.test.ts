import i18next from "i18next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function bulkDeleteHandler() {
    const source = readFileSync(
        path.join(dirname, "board-archive-dialog.tsx"),
        "utf8"
    );
    const start = source.indexOf("const handleConfirmDelete = async");
    const end = source.indexOf("return (", start);
    expect(start, "handleConfirmDelete").toBeGreaterThan(-1);
    return { body: source.slice(start, end), source };
}

function translator(lng: "en" | "ru") {
    const instance = i18next.createInstance();
    void instance.init({
        defaultNS: "board",
        initAsync: false,
        lng,
        resources: { en: { board: boardEn }, ru: { board: boardRu } },
    });
    return instance.t;
}

describe("bulk delete outcome (#453)", () => {
    it("reports deleted, partly deleted or failed, and keeps the failed Tasks selected", () => {
        const { body } = bulkDeleteHandler();

        const run = body.indexOf("await deleteTasks(ids)");
        expect(run, "bulk delete").toBeGreaterThan(-1);
        const after = body.slice(run);
        expect(
            after.indexOf("setSelectedIds(new Set(failed))")
        ).toBeGreaterThan(-1);
        expect(after.indexOf('t("archive.deletedCount"')).toBeGreaterThan(-1);
        expect(after.indexOf('t("archive.deletedPartly"')).toBeGreaterThan(-1);
        expect(after.indexOf('t("archive.deleteFailedCount"')).toBeGreaterThan(
            -1
        );
    });

    it("asks with the shared ConfirmDialog", () => {
        const { source } = bulkDeleteHandler();

        expect(source.indexOf("<ConfirmDialog")).toBeGreaterThan(-1);
        expect(source.indexOf("<AlertDialog")).toBe(-1);
    });

    it("counts deleted and failed Tasks, in EN and RU", () => {
        const en = translator("en");
        const ru = translator("ru");

        expect(en("archive.deleteFailedCount", { count: 1 })).toBe(
            "Could not delete 1 task"
        );
        expect(en("archive.deleteFailedCount", { count: 3 })).toBe(
            "Could not delete 3 tasks"
        );
        expect(ru("archive.deleteFailedCount", { count: 21 })).toBe(
            "Не удалось удалить 21 задачу"
        );
        expect(ru("archive.deleteFailedCount", { count: 3 })).toBe(
            "Не удалось удалить 3 задачи"
        );
        expect(ru("archive.deleteFailedCount", { count: 5 })).toBe(
            "Не удалось удалить 5 задач"
        );
        expect(
            en("archive.deletedPartly", {
                count: 1,
                done: 2,
                failed: 1,
                total: 3,
            })
        ).toBe(
            "Deleted 2 of 3 tasks. 1 could not be deleted and stays selected."
        );
        expect(
            en("archive.deletedPartly", {
                count: 2,
                done: 1,
                failed: 2,
                total: 3,
            })
        ).toBe(
            "Deleted 1 of 3 tasks. 2 could not be deleted and stay selected."
        );
        expect(
            ru("archive.deletedPartly", {
                count: 1,
                done: 2,
                failed: 1,
                total: 3,
            })
        ).toBe(
            "Удалено задач: 2 из 3. Не удалось удалить: 1, она осталась выбранной."
        );
        expect(
            ru("archive.deletedPartly", {
                count: 2,
                done: 1,
                failed: 2,
                total: 3,
            })
        ).toBe(
            "Удалено задач: 1 из 3. Не удалось удалить: 2, они остались выбранными."
        );
    });
});
