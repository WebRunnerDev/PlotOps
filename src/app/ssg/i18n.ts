import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { namespaces, resources } from "@/app/locales/resources";

let initialized = false;

/** Fixed-locale i18n for build-time SSG (no LanguageDetector). */
export function initSsgI18n() {
    if (initialized) {
        return i18n;
    }

    void i18n.use(initReactI18next).init({
        debug: false,
        defaultNS: "common",
        fallbackLng: "ru",
        initAsync: false,
        interpolation: {
            escapeValue: false,
        },
        lng: "ru",
        ns: [...namespaces],
        resources,
    });

    initialized = true;
    return i18n;
}
