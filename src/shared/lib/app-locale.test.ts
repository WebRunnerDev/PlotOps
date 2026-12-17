import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatRelativeTime } from "./app-locale";

describe("formatRelativeTime", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-17T10:00:00Z"));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        ["en", "2 days ago"],
        ["ru", "2 дня назад"],
    ] as const)(
        "names an instant two days back, in %s, «%s»",
        (locale, expected) => {
            expect(formatRelativeTime("2026-12-15T10:00:00Z", locale)).toBe(
                expected
            );
        }
    );
});
