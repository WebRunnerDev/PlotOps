/** "5 minutes ago" within a week, the date and time after that. */
export function formatRelativeOrAbsolute(
    iso: string | undefined,
    locale: string
): string {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";

    const deltaMs = date.getTime() - Date.now();
    const absSeconds = Math.abs(deltaMs) / 1000;
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

    if (absSeconds < 60) {
        return rtf.format(Math.round(deltaMs / 1000), "second");
    }
    if (absSeconds < 3600) {
        return rtf.format(Math.round(deltaMs / 60_000), "minute");
    }
    if (absSeconds < 86_400) {
        return rtf.format(Math.round(deltaMs / 3_600_000), "hour");
    }
    if (absSeconds < 86_400 * 7) {
        return rtf.format(Math.round(deltaMs / 86_400_000), "day");
    }

    return new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(date);
}
