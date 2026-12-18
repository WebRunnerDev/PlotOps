import { describe, expect, it } from "vitest";

import { type BootCover, nextBootCovers } from "./next-boot-covers";

const boot: BootCover = { exiting: false, key: "boot" };

describe("nextBootCovers", () => {
    it("adds the cover when shown with none on screen", () => {
        expect(nextBootCovers([], true, "boot")).toEqual([boot]);
    });

    it("returns the same list when the shown cover is already current", () => {
        const covers = [boot];

        expect(nextBootCovers(covers, true, "boot")).toBe(covers);
    });

    it("sends every cover out when hidden", () => {
        expect(nextBootCovers([boot], false, "boot")).toEqual([
            { exiting: true, key: "boot" },
        ]);
    });

    it("keeps the old cover exiting while a new key enters", () => {
        expect(nextBootCovers([boot], true, "boot-error")).toEqual([
            { exiting: true, key: "boot" },
            { exiting: false, key: "boot-error" },
        ]);
    });

    it("keeps a cover shown again during its exit", () => {
        expect(
            nextBootCovers([{ exiting: true, key: "boot" }], true, "boot")
        ).toEqual([boot]);
    });

    it("adds nothing while hidden with none on screen", () => {
        const covers: BootCover[] = [];

        expect(nextBootCovers(covers, false, "boot")).toBe(covers);
    });
});
