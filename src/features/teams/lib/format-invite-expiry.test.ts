import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatExpiresAt } from "@/features/teams/lib/format-invite-expiry";

const t = (key: string, options?: Record<string, unknown>) =>
    options ? `${key}:${String(options.count)}` : key;

describe("formatExpiresAt", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date("2026-12-17T12:00:00Z") });
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        ["no expiry", null, "members.expiresNever"],
        ["a past date", "2026-12-17T11:59:00Z", "members.expiresSoon"],
        ["an invalid date", "soon", "members.expiresSoon"],
        ["under a day", "2026-12-17T13:00:00Z", "members.expiresInDays:1"],
        [
            "a part of a day rounds up",
            "2026-12-19T13:00:00Z",
            "members.expiresInDays:3",
        ],
    ])("%s", (_title, expiresAt, expected) => {
        expect(formatExpiresAt(expiresAt, t)).toBe(expected);
    });
});
