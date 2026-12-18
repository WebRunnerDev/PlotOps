import type { BackendModule } from "i18next";

import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import {
    APP_LOCALES,
    appLocale,
    FALLBACK_APP_LOCALE,
} from "@/shared/lib/app-locale";
import { newDeployReloader } from "@/shared/lib/chunk-load-error";

import { loadLocale } from "./locales/load-locale";
import { namespaces } from "./locales/namespaces";

function syncDocumentLanguage() {
    document.documentElement.lang = appLocale();
}

/**
 * Reads a namespace from its language's chunk. A chunk that fails to load
 * means this tab predates a deploy, and the browser may keep the failed import
 * for the page's life, so retrying is pointless: reload once instead, as a
 * failed route chunk does. After that, the text shows its keys.
 */
const localeBackend: BackendModule = {
    init() {
        // Nothing to configure: the chunks are part of the build.
    },
    read(language, namespace, callback) {
        loadLocale(language).then(
            (bundle) => {
                callback(
                    null,
                    bundle?.[namespace as keyof typeof bundle] ?? {}
                );
            },
            (error: unknown) => {
                newDeployReloader.reload();
                callback(error as Error, false);
            }
        );
    },
    type: "backend",
};

/**
 * Settles once the UI language's text has loaded: `main.tsx` renders after
 * it, so no key shows on the first frame. Another language loads when it is
 * switched to, or by `i18n.loadLanguages` (the palette and Notification
 * search read every language).
 */
export const i18nReady: Promise<unknown> = i18n
    .use(localeBackend)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        debug: false,
        defaultNS: "common",
        // The detector's default order ends with `htmlTag`, and index.html
        // ships `<html lang="ru">`. With `supportedLngs`, i18next takes the
        // first exact match among all the codes before it tries `en-US` as
        // `en`, so that "ru" beat an `en-US` browser. `<html lang>` is our
        // output (syncDocumentLanguage), never an input.
        detection: {
            order: [
                "querystring",
                "cookie",
                "localStorage",
                "sessionStorage",
                "navigator",
            ],
        },
        // i18next loads the fallback language too: Russian has every key
        // English has (locales.test.ts), so it gets none, and a Russian
        // visitor downloads Russian text only (TASK-211).
        fallbackLng: { default: [FALLBACK_APP_LOCALE], ru: [] },
        interpolation: {
            escapeValue: false,
        },
        ns: [...namespaces],
        // A language loaded later (`loadLanguages`) re-renders the
        // components that read it.
        react: { bindI18n: "languageChanged loaded" },
        // `de-DE` falls back to en, `ru-RU` resolves to ru: language and
        // resolvedLanguage are always one of these, so dates follow the text.
        supportedLngs: [...APP_LOCALES],
    });

i18n.on("languageChanged", syncDocumentLanguage);
syncDocumentLanguage();

export { default } from "i18next";
