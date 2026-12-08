import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import { namespaces, resources } from "./locales/resources";

function syncDocumentLanguage(language: string) {
    const locale = language.startsWith("en") ? "en" : "ru";
    document.documentElement.lang = locale;
}

i18n.use(LanguageDetector)
    .use(initReactI18next)
    .init({
        debug: false,
        defaultNS: "common",
        fallbackLng: "ru",
        interpolation: {
            escapeValue: false,
        },
        ns: [...namespaces],
        resources,
    });

i18n.on("languageChanged", syncDocumentLanguage);
syncDocumentLanguage(i18n.language);

export { default } from "i18next";
