import type { RowSelectionState } from "@tanstack/react-table";

import { describe, expect, it } from "vitest";

import {
    selectRowRange,
    toggleRowSelection,
} from "@/features/sprints/model/backlog-row-selection";

const ROWS = ["a", "b", "c", "d", "e"];

describe("backlog row selection (BUG-307)", () => {
    it("Shift selects every row from the anchor down to the target", () => {
        expect(
            selectRowRange({
                anchorId: "b",
                orderedIds: ROWS,
                selection: { b: true },
                targetId: "d",
            })
        ).toEqual({ b: true, c: true, d: true });
    });

    it("Shift selects upwards when the target is above the anchor", () => {
        expect(
            selectRowRange({
                anchorId: "d",
                orderedIds: ROWS,
                selection: { d: true },
                targetId: "a",
            })
        ).toEqual({ a: true, b: true, c: true, d: true });
    });

    it("keeps rows selected outside the range", () => {
        expect(
            selectRowRange({
                anchorId: "c",
                orderedIds: ROWS,
                selection: { a: true, c: true, x: true },
                targetId: "d",
            })
        ).toEqual({ a: true, c: true, d: true, x: true });
    });

    it("clears the range when the target was already selected", () => {
        expect(
            selectRowRange({
                anchorId: "b",
                orderedIds: ROWS,
                selection: { a: true, b: true, c: true, d: true },
                targetId: "d",
            })
        ).toEqual({ a: true });
    });

    it("toggles the target alone without an anchor in this list", () => {
        expect(
            selectRowRange({
                anchorId: undefined,
                orderedIds: ROWS,
                selection: { a: true },
                targetId: "c",
            })
        ).toEqual({ a: true, c: true });
        expect(
            selectRowRange({
                anchorId: "gone",
                orderedIds: ROWS,
                selection: {},
                targetId: "c",
            })
        ).toEqual({ c: true });
    });

    it("leaves the selection alone when the target is not listed", () => {
        const selection: RowSelectionState = { a: true };
        expect(
            selectRowRange({
                anchorId: "a",
                orderedIds: ROWS,
                selection,
                targetId: "zz",
            })
        ).toBe(selection);
    });

    it("toggles one row and keeps the rest", () => {
        expect(toggleRowSelection({ a: true }, "b")).toEqual({
            a: true,
            b: true,
        });
        expect(toggleRowSelection({ a: true, b: true }, "a")).toEqual({
            b: true,
        });
    });
});
