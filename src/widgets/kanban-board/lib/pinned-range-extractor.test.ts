import { describe, expect, it } from "vitest";

import { pinnedRangeExtractor } from "./pinned-range-extractor";

const range = { count: 100, endIndex: 22, overscan: 1, startIndex: 20 };

describe("pinnedRangeExtractor", () => {
    it("mounts the visible cards and the overscan when nothing is pinned", () => {
        expect(pinnedRangeExtractor([])(range)).toEqual([19, 20, 21, 22, 23]);
    });

    it("keeps a pinned card above the range mounted with its neighbours, in list order", () => {
        expect(pinnedRangeExtractor([5])(range)).toEqual([
            4, 5, 6, 19, 20, 21, 22, 23,
        ]);
    });

    it("keeps a pinned card below the range mounted with its neighbours, in list order", () => {
        expect(pinnedRangeExtractor([50])(range)).toEqual([
            19, 20, 21, 22, 23, 49, 50, 51,
        ]);
    });

    it("mounts a card that is both pinned and visible once", () => {
        expect(pinnedRangeExtractor([21])(range)).toEqual([19, 20, 21, 22, 23]);
    });

    it("has no neighbour before the first card", () => {
        expect(pinnedRangeExtractor([0])(range).slice(0, 2)).toEqual([0, 1]);
    });

    it("has no neighbour after the last card", () => {
        expect(pinnedRangeExtractor([99])(range).slice(-2)).toEqual([98, 99]);
    });

    it("ignores a pinned card that is not in this column", () => {
        expect(pinnedRangeExtractor([-1])(range)).toEqual([19, 20, 21, 22, 23]);
    });
});
