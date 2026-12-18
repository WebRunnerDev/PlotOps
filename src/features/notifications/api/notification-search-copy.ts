import i18next from "i18next";

import type { UiCopyLookup } from "@/features/notifications/lib/expand-notification-search-query";

import { APP_LOCALES } from "@/shared/lib/app-locale";

/**
 * Loads every UI language into i18next: the app loads only the one it shows
 * (`src/app/i18n.ts`), and search matches the copy of all of them. Call it
 * before a search that reads `notificationSearchCopy`.
 */
export async function loadNotificationSearchCopy(): Promise<void> {
    if (!i18next.isInitialized) return;
    await i18next.loadLanguages([...APP_LOCALES]);
}

/**
 * `common` strings from the app's i18next in every language it has loaded
 * (`loadNotificationSearchCopy` loads them all). Before init (a test that
 * never loads it) there is no copy, and search falls back to kind names and
 * aliases.
 */
export const notificationSearchCopy: UiCopyLookup = (key) => {
    if (!i18next.isInitialized) return [];
    return APP_LOCALES.flatMap((locale) => {
        const value: unknown = i18next.getResource(locale, "common", key);
        return typeof value === "string" ? [value] : [];
    });
};
