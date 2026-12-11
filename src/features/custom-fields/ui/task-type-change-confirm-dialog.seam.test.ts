import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
    readFileSync(path.join(dirname, relative), "utf8");

const dialog = read("task-type-change-confirm-dialog.tsx");
const locales = {
    en: JSON.parse(read("../../../app/locales/board/en.json")) as {
        typeChange: Record<string, string>;
    },
    ru: JSON.parse(read("../../../app/locales/board/ru.json")) as {
        typeChange: Record<string, string>;
    },
};

describe("TaskTypeChangeConfirmDialog (TASK-334)", () => {
    it("lets the keyboard reach and scroll the list of hidden fields", () => {
        const start = dialog.indexOf("overflow-y-auto");
        expect(start).toBeGreaterThan(-1);
        const region = dialog.slice(
            dialog.lastIndexOf("<span", start),
            dialog.indexOf(">", dialog.indexOf("}", start))
        );
        expect(region).toContain("tabIndex={0}");
        expect(region).toContain('role="group"');
        expect(region).toContain('aria-label={t("typeChange.fieldsLabel")}');
        expect(region).toContain("focus-visible:ring-3");
    });

    it.each(["en", "ru"] as const)(
        "has %s copy naming the list of hidden fields",
        (locale) => {
            expect(locales[locale].typeChange.fieldsLabel).toEqual(
                expect.any(String)
            );
        }
    );
});
