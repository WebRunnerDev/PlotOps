import { describe, expect, it } from "vitest";

import { boardSwitcherCurrent } from "./board-switcher-current";

const boards = [
    { id: "board-1", name: "Delivery" },
    { id: "board-2", name: "Support" },
];

describe("boardSwitcherCurrent", () => {
    it("names the current Board from the loaded Boards", () => {
        expect(boardSwitcherCurrent(boards, "board-2")).toEqual({
            kind: "board",
            name: "Support",
        });
    });

    it("says Unknown board only when the loaded Boards lack it", () => {
        expect(boardSwitcherCurrent(boards, "board-9")).toEqual({
            kind: "unknown",
        });
    });

    it("is loading, not Unknown board, while the Boards have no data (pending, paused offline or failed)", () => {
        expect(boardSwitcherCurrent(undefined, "board-1")).toEqual({
            kind: "loading",
        });
    });
});
