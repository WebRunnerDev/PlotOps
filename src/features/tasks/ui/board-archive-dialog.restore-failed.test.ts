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
});
