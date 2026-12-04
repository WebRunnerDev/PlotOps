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

        const { source } = bulkDeleteHandler();

        const run = body.indexOf("await deleteTasks(ids)");
        expect(run, "bulk delete").toBeGreaterThan(-1);
        const after = body.slice(run);
        expect(
            after.indexOf("setSelectedIds(new Set(outcome.failed))")
        ).toBeGreaterThan(-1);
        const toastAt = after.indexOf(
            "toastBulkOutcome(t, outcome, BULK_DELETE_TOAST_KEYS, {"
        );
        expect(toastAt, "toastBulkOutcome").toBeGreaterThan(-1);
        // The toast names a refused Parent Task by its key.
        expect(after.indexOf("taskKey:", toastAt)).toBeGreaterThan(toastAt);

        const keys = source.slice(
            source.indexOf("const BULK_DELETE_TOAST_KEYS"),
            source.indexOf("};", source.indexOf("const BULK_DELETE_TOAST_KEYS"))
        );
        expect(keys).toContain('done: "archive.deletedCount"');
        expect(keys).toContain('failedCount: "archive.deleteFailedCount"');
        expect(keys).toContain('failedOne: "tasks.deleteFailed"');
        expect(keys).toContain('partly: "archive.deletedPartly"');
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
        // No pronoun: "она" would also be picked for 21, 31, 101...
        for (const failed of [1, 2, 5, 21]) {
            expect(
                ru("archive.deletedPartly", {
                    count: failed,
                    done: 30,
                    failed,
                    total: 30 + failed,
                })
            ).toBe(
                `Удалено задач: 30 из ${30 + failed}. Не удалось удалить: ${failed} — выделение сохранено.`
            );
        }
    });

    it("names one deleted Task in the singular, in EN and RU", () => {
        const en = translator("en");
        const ru = translator("ru");

        expect(en("archive.deletedCount", { count: 1 })).toBe("Deleted 1 task");
        expect(en("archive.deletedCount", { count: 3 })).toBe(
            "Deleted 3 tasks"
        );
        expect(en("archive.bulkDeleteTitle", { count: 1 })).toBe(
            "Delete 1 archived task?"
        );
        expect(en("archive.bulkDeleteTitle", { count: 2 })).toBe(
            "Delete 2 archived tasks?"
        );
        expect(en("archive.bulkDeleteDescription", { count: 1 })).toBe(
            "1 task will be permanently removed. This cannot be undone."
        );
        expect(en("archive.bulkDeleteDescription", { count: 2 })).toBe(
            "2 tasks will be permanently removed. This cannot be undone."
        );
        expect(ru("archive.bulkDeleteTitle", { count: 21 })).toBe(
            "Удалить 21 задачу из архива?"
        );
        expect(ru("archive.bulkDeleteTitle", { count: 3 })).toBe(
            "Удалить 3 задачи из архива?"
        );
        expect(ru("archive.bulkDeleteTitle", { count: 5 })).toBe(
            "Удалить 5 задач из архива?"
        );
        expect(ru("archive.bulkDeleteDescription", { count: 21 })).toBe(
            "21 задача будет удалена навсегда. Это нельзя отменить."
        );
        expect(ru("archive.bulkDeleteDescription", { count: 3 })).toBe(
            "3 задачи будут удалены навсегда. Это нельзя отменить."
        );
        expect(ru("archive.bulkDeleteDescription", { count: 5 })).toBe(
            "5 задач будут удалены навсегда. Это нельзя отменить."
        );
    });
});
