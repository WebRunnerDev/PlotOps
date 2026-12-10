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
        vi.stubGlobal("document", {
            cookie: "",
            documentElement: { lang: "" },
        });
        browserLanguages("de-DE", "de");
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it("an unsupported browser language gets Russian text and Russian dates", async () => {
        const { default: i18n } = await import("./i18n");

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
        // Runs after the case above: the module cache hands back the instance
        // it booted, so this switches it with changeLanguage().
        const { default: i18n } = await import("./i18n");
        browserLanguages("en-US", "en");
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
