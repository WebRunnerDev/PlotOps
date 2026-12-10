import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import {
    APP_LOCALES,
    appLocale,
    FALLBACK_APP_LOCALE,
} from "@/shared/lib/app-locale";

import { namespaces, resources } from "./locales/resources";

function syncDocumentLanguage() {
    document.documentElement.lang = appLocale();
}

i18n.use(LanguageDetector)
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
        fallbackLng: FALLBACK_APP_LOCALE,
        interpolation: {
            escapeValue: false,
        },
        ns: [...namespaces],
        resources,
        // `de-DE` falls back to ru, `en-US` resolves to en: language and
        // resolvedLanguage are always one of these, so dates follow the text.
        supportedLngs: [...APP_LOCALES],
    });

i18n.on("languageChanged", syncDocumentLanguage);
syncDocumentLanguage();

export { default } from "i18next";
