import { describe, expect, it } from "vitest";

import { isLinkPeerDone } from "./is-link-peer-done";

const columns = new Map([
    [
        "board-a",
        [
            { id: "todo", isDone: false, name: "To Do" },
            { id: "shipped", isDone: true, name: "Shipped" },
        ],
    ],
]);

describe("isLinkPeerDone", () => {
    it("is true for a peer in its Board's Done column, whatever its name", () => {
        expect(
            isLinkPeerDone(columns, {
                otherBoardId: "board-a",
                otherStatus: "shipped",
            })
        ).toBe(true);
    });

    it("is false for an open column", () => {
        expect(
            isLinkPeerDone(columns, {
                otherBoardId: "board-a",
                otherStatus: "todo",
            })
        ).toBe(false);
    });

    it("is false while the peer's Board columns are not loaded", () => {
        expect(
            isLinkPeerDone(columns, {
                otherBoardId: "board-b",
                otherStatus: "done",
            })
        ).toBe(false);
    });
});
