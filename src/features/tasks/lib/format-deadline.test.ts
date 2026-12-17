import { afterEach, describe, expect, it, vi } from "vitest";

import { formatDeadline } from "./format-deadline";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("formatDeadline", () => {
    it.each([
        ["en", "Aug 7"],
        ["ru", "7 авг."],
    ])("formats the day and month in %s", (locale, expected) => {
        expect(formatDeadline("2026-08-07", locale)).toBe(expected);
    });

    it("returns text that is not an ISO date as it is", () => {
        expect(formatDeadline("soon", "en")).toBe("soon");
    });

    it("builds one Intl formatter for many Deadlines in one locale", async () => {
        let built = 0;
        class CountingFormat extends Intl.DateTimeFormat {
            constructor(locale?: string, options?: Intl.DateTimeFormatOptions) {
                super(locale, options);
                built++;
            }
        }
        vi.stubGlobal("Intl", { DateTimeFormat: CountingFormat });
        vi.resetModules();
        const fresh = await import("./format-deadline");

        fresh.formatDeadline("2026-08-07", "en");
        fresh.formatDeadline("2026-08-08", "en");
        fresh.formatDeadline("2026-08-09", "en");

        expect(built).toBe(1);
    });
});
