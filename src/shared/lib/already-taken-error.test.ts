import { describe, expect, it } from "vitest";

import { AlreadyTakenError, isAlreadyTaken } from "./already-taken-error";

describe("isAlreadyTaken", () => {
    it("is true for the domain error", () => {
        expect(isAlreadyTaken(new AlreadyTakenError("taken"))).toBe(true);
    });

    it("is true for a Postgres unique violation", () => {
        expect(isAlreadyTaken({ code: "23505", message: "dup" })).toBe(true);
    });

    it.each([
        ["another Postgres error", { code: "42501" }],
        ["a plain error", new Error("taken")],
        ["nothing", undefined],
    ])("is false for %s", (_name, error) => {
        expect(isAlreadyTaken(error)).toBe(false);
    });
});
