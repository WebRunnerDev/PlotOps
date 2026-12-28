import { describe, expect, it } from "vitest";

import { parseNotificationsSearch } from "./notifications-search";

describe("parseNotificationsSearch", () => {
    it.each([
        ["a number", 60, 60],
        ["a numeric string", "60", 60],
        ["a fraction, rounded down", 30.7, 30],
        ["a negative number", -1, 0],
        ["text", "abc", 0],
        ["an empty string", "", 0],
        ["nothing", undefined, 0],
    ])("offset from %s", (_name, offset, expected) => {
        expect(parseNotificationsSearch({ offset }).offset).toBe(expected);
    });

    it.each([
        ["a positive number", 10, 10],
        ["zero", 0, undefined],
        ["nothing", undefined, undefined],
    ])("limit from %s", (_name, limit, expected) => {
        expect(parseNotificationsSearch({ limit }).limit).toBe(expected);
    });

    it.each(["projectId", "q", "returnBoardId", "returnProjectId"] as const)(
        "%s keeps a string and drops anything else",
        (key) => {
            expect(parseNotificationsSearch({ [key]: "x" })[key]).toBe("x");
            expect(parseNotificationsSearch({ [key]: 1 })[key]).toBeUndefined();
        }
    );
});
