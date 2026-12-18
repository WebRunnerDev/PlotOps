import { describe, expect, it } from "vitest";

import { keepEqualMapValues } from "./keep-equal-map-values";

const bug = { id: "bug" };
const ui = { id: "ui" };

describe("keepEqualMapValues", () => {
    it.each([
        ["an array with the same items", [bug, ui], [bug, ui]],
        [
            "an object with the same fields",
            { done: 1, total: 2 },
            { done: 1, total: 2 },
        ],
    ])("keeps the earlier value for %s", (_case, earlier, rebuilt) => {
        const kept = keepEqualMapValues(
            new Map([["a", earlier]]),
            new Map([["a", rebuilt]])
        );

        expect(kept.get("a")).toBe(earlier);
    });

    it.each([
        ["an array with another item", [bug, ui], [bug, { id: "ui" }]],
        ["an array with one item more", [bug], [bug, ui]],
        [
            "an object with another field value",
            { done: 1, total: 2 },
            { done: 2, total: 2 },
        ],
    ])("takes the new value for %s", (_case, earlier, rebuilt) => {
        const kept = keepEqualMapValues(
            new Map([["a", earlier]]),
            new Map([["a", rebuilt]])
        );

        expect(kept.get("a")).toBe(rebuilt);
    });

    it("takes a key the earlier map did not have and drops one the new map has not", () => {
        const added = [ui];
        const kept = keepEqualMapValues(
            new Map([["gone", [bug]]]),
            new Map([["new", added]])
        );

        expect([...kept]).toEqual([["new", added]]);
        expect(kept.get("new")).toBe(added);
    });
});
