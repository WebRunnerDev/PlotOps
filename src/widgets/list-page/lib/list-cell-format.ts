import { formatDeadline, toIsoDate } from "@/features/tasks";
import { appLocale } from "@/shared/lib/app-locale";

/** An instant as the viewer's calendar day, e.g. «1 Dec». */
export function formatListDay(iso: string): string {
    return formatDeadline(toIsoDate(new Date(iso)), appLocale());
}

/**
 * Up to two capitals from a person's name for the avatar fallback: the first
 * letter of each of the first two words («Olga Owner» → «OO»).
 */
export function listInitials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}
