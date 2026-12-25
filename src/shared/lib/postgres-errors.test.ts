import { describe, expect, it } from "vitest";

import { isUniqueViolation } from "./postgres-errors";

describe("isUniqueViolation", () => {
    it("is true for an error with code 23505", () => {
        expect(isUniqueViolation({ code: "23505", message: "dup" })).toBe(true);
    });

    it.each([
        ["another Postgres code", { code: "23503" }],
        ["an error without a code", new Error("23505")],
        ["a string", "23505"],
        ["null", null],
        ["undefined", undefined],
    ])("is false for %s", (_case, error) => {
        expect(isUniqueViolation(error)).toBe(false);
    });
});
