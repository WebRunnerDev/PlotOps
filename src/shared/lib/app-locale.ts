// The one source of the UI language for formatting. Text, `Intl` and
// date-fns read it here, so a browser language the app has no strings for
// gets dates in the fallback language too, never a mix.
//
// Read `appLocale()`, not `i18n.language`: it is typed `AppLocale`, and
// anything outside `APP_LOCALES` comes back as the one fallback.
// `i18n.language` is a plain string, undefined before init and possibly
// i18next's `cimode`.

import type { Locale } from "date-fns";

import { enUS, ru } from "date-fns/locale";
import i18n from "i18next";

export const APP_LOCALES = ["ru", "en"] as const;

export type AppLocale = (typeof APP_LOCALES)[number];

/** Text for a language outside `APP_LOCALES` falls back to this one. */
export const FALLBACK_APP_LOCALE: AppLocale = "en";

const DATE_LOCALES: Record<AppLocale, Locale> = { en: enUS, ru };

/** date-fns locale for the UI language. */
export function appDateLocale(): Locale {
    return dateLocaleFor(appLocale());
}

/** The language the UI text is shown in. */
export function appLocale(): AppLocale {
    return toAppLocale(i18n.resolvedLanguage);
}

/** date-fns locale for a given UI language. */
export function dateLocaleFor(locale: AppLocale): Locale {
    return DATE_LOCALES[locale];
}

function toAppLocale(language: string | undefined): AppLocale {
    return (
        APP_LOCALES.find((locale) => locale === language) ?? FALLBACK_APP_LOCALE
    );
}
