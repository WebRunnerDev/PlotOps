import i18next from "i18next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

const dirname = path.dirname(fileURLToPath(import.meta.url));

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

describe("bulk restore where every Task fails", () => {
    it("uses the singular only for one Task, the count otherwise", () => {
        const source = readFileSync(
            path.join(dirname, "board-archive-dialog.tsx"),
            "utf8"
        );

        expect(source).toMatch(
            /failed\.length === 1\s*\?\s*t\("archive\.restoreFailed"\)\s*:\s*t\("archive\.restoreFailedCount",\s*\{\s*count:\s*failed\.length/
        );
    });

    it("counts several failed Tasks, in EN and RU", () => {
        const en = translator("en");
        const ru = translator("ru");

        expect(en("archive.restoreFailed")).toBe("Could not restore this task");
        expect(en("archive.restoreFailedCount", { count: 3 })).toBe(
            "Could not restore 3 tasks"
        );
        expect(ru("archive.restoreFailedCount", { count: 21 })).toBe(
            "Не удалось восстановить 21 задачу"
        );
        expect(ru("archive.restoreFailedCount", { count: 3 })).toBe(
            "Не удалось восстановить 3 задачи"
        );
        expect(ru("archive.restoreFailedCount", { count: 5 })).toBe(
            "Не удалось восстановить 5 задач"
        );
    });

    it("names one restored or failed Task in the singular, in EN and RU", () => {
        const source = readFileSync(
            path.join(dirname, "board-archive-dialog.tsx"),
            "utf8"
        );
        const partly = source.indexOf('t("archive.restoredPartly", {');
        expect(partly, "partial restore toast").toBeGreaterThan(-1);
        const callEnd = source.indexOf("})", partly);
        expect(
            source.slice(partly, callEnd).indexOf("count: failed.length"),
            "plural picked by the failed count"
        ).toBeGreaterThan(-1);

        const en = translator("en");
        const ru = translator("ru");

        expect(en("archive.restoredCount", { count: 1 })).toBe(
            "Restored 1 task"
        );
        expect(en("archive.restoredCount", { count: 3 })).toBe(
            "Restored 3 tasks"
        );
        expect(
            en("archive.restoredPartly", {
                count: 1,
                done: 2,
                failed: 1,
                total: 3,
            })
        ).toBe(
            "Restored 2 of 3 tasks. 1 could not be restored and stays selected."
        );
        expect(
            en("archive.restoredPartly", {
                count: 2,
                done: 1,
                failed: 2,
                total: 3,
            })
        ).toBe(
            "Restored 1 of 3 tasks. 2 could not be restored and stay selected."
        );
        for (const failed of [1, 3, 5, 21]) {
            expect(
                ru("archive.restoredPartly", {
                    count: failed,
                    done: 30,
                    failed,
                    total: 30 + failed,
                })
            ).toBe(
                `Восстановлено задач: 30 из ${30 + failed}. Не удалось восстановить: ${failed} — выделение сохранено.`
            );
        }
    });
});
