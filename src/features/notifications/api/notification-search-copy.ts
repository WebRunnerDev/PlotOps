import i18next from "i18next";

import type { UiCopyLookup } from "@/features/notifications/lib/expand-notification-search-query";

import { APP_LOCALES } from "@/shared/lib/app-locale";

/**
 * `common` strings from the app's i18next, which holds every language
 * (`src/app/i18n.ts`). Before init (a test that never loads it) there is no
 * copy, and search falls back to kind names and aliases.
 */
export const notificationSearchCopy: UiCopyLookup = (key) => {
    if (!i18next.isInitialized) return [];
    return APP_LOCALES.flatMap((locale) => {
        const value: unknown = i18next.getResource(locale, "common", key);
        return typeof value === "string" ? [value] : [];
    });
};
