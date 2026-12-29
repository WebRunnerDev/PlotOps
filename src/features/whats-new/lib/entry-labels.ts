import { format, parseISO } from "date-fns";

import { dateLocaleFor } from "@/shared/lib/app-locale";

import type { WhatsNewEntry, WhatsNewLocale } from "../model/releases";

/** A release's day, or the days a pre-1.0 period ran. */
export function formatEntryDate(entry: WhatsNewEntry, locale: WhatsNewLocale) {
    const dateLocale = dateLocaleFor(locale);
    const to = format(parseISO(entry.date), "d MMM yyyy", {
        locale: dateLocale,
    });

    if (!entry.from) {
        return to;
    }

    const from = format(parseISO(entry.from), "d MMM", { locale: dateLocale });
    return `${from} – ${to}`;
}

/** Short name in the list of versions: `v1.2.0`, or a period's title. */
export function shortEntryLabel(entry: WhatsNewEntry, locale: WhatsNewLocale) {
    return entry.version === null
        ? (entry.title?.[locale] ?? formatEntryDate(entry, locale))
        : versionLabel(entry.version);
}

/** A release as the page writes it: `v1.2.0`. */
export function versionLabel(version: string) {
    return `v${version}`;
}
