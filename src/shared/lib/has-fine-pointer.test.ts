import { afterEach, describe, expect, it, vi } from "vitest";

import { hasFinePointer } from "./has-fine-pointer";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("hasFinePointer", () => {
    it.each([
        [true, "with a mouse or trackpad", "(pointer: fine)"],
        [false, "on a touch screen", "(pointer: coarse)"],
    ])("is %s %s", (expected, _, matching) => {
        vi.stubGlobal("matchMedia", (query: string) => ({
            matches: query === matching,
        }));
        expect(hasFinePointer()).toBe(expected);
    });

    it("is false where there is no matchMedia, as in a prerender", () => {
        // Node has none.
        expect(globalThis.matchMedia).toBeUndefined();
        expect(hasFinePointer()).toBe(false);
    });
});
