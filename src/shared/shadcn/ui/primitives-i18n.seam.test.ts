import i18next from "i18next";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import commonEn from "@/app/locales/common/en.json";
import commonRu from "@/app/locales/common/ru.json";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function read(relative: string) {
    return fs.readFileSync(path.join(dirname, relative), "utf8");
}

function translator(lng: "en" | "ru") {
    const instance = i18next.createInstance();
    void instance.init({
        defaultNS: "common",
        initAsync: false,
        lng,
        resources: { en: { common: commonEn }, ru: { common: commonRu } },
    });
    return (key: string) => instance.t(key);
}

describe("shared primitives speak the app's language", () => {
    it("names the dialog close button through t()", () => {
        const source = read("dialog.tsx");

        expect(source).toMatch(/useTranslation\("common"\)/);
        expect(source).toMatch(
            /<span className="sr-only">\{t\("actions\.close"\)\}<\/span>/
        );
        expect(source).not.toMatch(/>\s*Close\s*</);
    });

    it("labels the spinner through t()", () => {
        const source = read("spinner.tsx");

        expect(source).toMatch(/aria-label=\{t\("loading"\)\}/);
        expect(source).not.toMatch(/aria-label="Loading"/);
    });

    it("labels the toast region and its close button through t()", () => {
        const source = read("sonner.tsx");

        expect(source).toMatch(
            /closeButtonAriaLabel:\s*t\("toasts\.dismiss"\)/
        );
        expect(source).toMatch(/containerAriaLabel=\{t\("toasts\.region"\)\}/);
        expect(source).not.toMatch(/"Dismiss notification"/);
    });

    it("gives chart loading labels a translated default", () => {
        const label = read("../../../components/charts/chart-loading-label.tsx");
        const lineLoading = read(
            "../../../components/charts/line-chart-loading.tsx"
        );

        for (const source of [label, lineLoading]) {
            expect(source).toMatch(/t\("loading"\)/);
            expect(source).not.toMatch(/= "Loading"/);
        }
    });

    it("says it in EN and RU", () => {
        const en = translator("en");
        const ru = translator("ru");

        expect(en("actions.close")).toBe("Close");
        expect(ru("actions.close")).toBe("Закрыть");
        expect(en("loading")).toBe("Loading");
        expect(ru("loading")).toBe("Загрузка");
        expect(en("toasts.dismiss")).toBe("Dismiss notification");
        expect(ru("toasts.dismiss")).toBe("Закрыть уведомление");
        expect(en("toasts.region")).toBe("Notifications");
        expect(ru("toasts.region")).toBe("Уведомления");
    });
});
