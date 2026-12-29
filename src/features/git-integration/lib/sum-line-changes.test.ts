import { describe, expect, it } from "vitest";

import { sumLineChanges } from "./sum-line-changes";

describe("sumLineChanges", () => {
    it("adds up each side over the files", () => {
        expect(
            sumLineChanges([
                { additions: 3, deletions: 1 },
                { additions: 4, deletions: 0 },
            ])
        ).toEqual({ additions: 7, deletions: 1 });
    });

    it("is zero on both sides with no files", () => {
        expect(sumLineChanges([])).toEqual({ additions: 0, deletions: 0 });
    });
});
