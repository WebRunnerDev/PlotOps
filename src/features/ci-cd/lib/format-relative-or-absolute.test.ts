import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatRelativeOrAbsolute } from "@/features/ci-cd/lib/format-relative-or-absolute";

describe("formatRelativeOrAbsolute", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date("2026-12-17T12:00:00Z") });
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        ["no date", undefined, "—"],
        ["an invalid date", "yesterday", "—"],
        ["seconds", "2026-12-17T11:59:30Z", "30 seconds ago"],
        ["minutes", "2026-12-17T11:55:00Z", "5 minutes ago"],
        ["hours", "2026-12-17T09:00:00Z", "3 hours ago"],
        ["days", "2026-12-15T12:00:00Z", "2 days ago"],
        ["a week and older", "2026-12-01T09:30:00Z", "Dec 1, 2026, 9:30 AM"],
    ])("%s", (_title, iso, expected) => {
        // Intl puts a narrow no-break space before AM / PM.
        expect(
            formatRelativeOrAbsolute(iso, "en-US").replaceAll("\u{202F}", " ")
        ).toBe(expected);
    });
});
