import { format } from "date-fns";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { appDateLocale, appLocale } from "@/shared/lib/app-locale";

const DECEMBER_10 = new Date(2026, 11, 10);

function browserLanguages(...languages: string[]) {
    vi.stubGlobal("navigator", { language: languages[0], languages });
}

/**
 * The app's real i18next setup, booted in a stubbed browser: text, `Intl`
 * and date-fns dates must all land on the same language.
 */
describe("app language follows the browser", () => {
    beforeAll(() => {
        // index.html ships `<html lang="ru">`, and the language detector can
        // read that attribute: if it did, an unsupported browser language
        // would get Russian instead of the English fallback.
        vi.stubGlobal("document", {
            cookie: "",
            documentElement: {
                getAttribute(name: string) {
                    return name === "lang" ? this.lang : undefined;
                },
                lang: "ru",
            },
        });
        browserLanguages("de-DE", "de");
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it("an unsupported browser language gets English text and English dates", async () => {
        const { default: i18n, i18nReady } = await import("./i18n");
        // The text loads from its language's chunk (TASK-211).
        await i18nReady;

        expect(i18n.t("common:back")).toBe("Back");
        expect(format(DECEMBER_10, "d MMMM", { locale: appDateLocale() })).toBe(
            "10 December"
        );
        expect(
            new Intl.DateTimeFormat(appLocale(), { month: "long" }).format(
                DECEMBER_10
            )
        ).toBe("December");
        expect(i18n.language).toBe("en");
        expect(appLocale()).toBe("en");
        expect(document.documentElement.lang).toBe("en");
    });

    it("a regional Russian browser gets Russian text and Russian dates", async () => {
        // Runs after the case above: the module cache hands back the instance
        // it booted, so this switches it with changeLanguage().
        const { default: i18n } = await import("./i18n");
        // Only the regional code: no bare "ru" in the list for an exact match
        // to find.
        browserLanguages("ru-RU");
        await i18n.changeLanguage();

        expect(i18n.t("common:back")).toBe("Назад");
        expect(format(DECEMBER_10, "d MMMM", { locale: appDateLocale() })).toBe(
            "10 декабря"
        );
        expect(
            new Intl.DateTimeFormat(appLocale(), { month: "long" }).format(
                DECEMBER_10
            )
        ).toBe("декабрь");
        expect(i18n.language).toBe("ru");
        expect(appLocale()).toBe("ru");
        expect(document.documentElement.lang).toBe("ru");
    });

    it("a regional English browser gets English text and English dates", async () => {
        // Runs after the Russian case, so the switch back to English is seen.
        const { default: i18n } = await import("./i18n");
        // Only the regional code, as Playwright's `locale: "en-US"` gives: no
        // bare "en" in the list for an exact match to find.
        browserLanguages("en-US");
        await i18n.changeLanguage();

        expect(i18n.t("common:back")).toBe("Back");
        expect(format(DECEMBER_10, "d MMMM", { locale: appDateLocale() })).toBe(
            "10 December"
        );
        expect(i18n.language).toBe("en");
        expect(appLocale()).toBe("en");
        expect(document.documentElement.lang).toBe("en");
    });
});
