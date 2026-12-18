import { describe, expect, it } from "vitest";

import {
    isSelectionDrag,
    resolveCrossColumnDragTaskIds,
} from "./selection-drag";

describe("resolveCrossColumnDragTaskIds", () => {
    it("returns only the active id when it is not selected", () => {
        expect(
            resolveCrossColumnDragTaskIds({
                activeId: "a",
                selectedIds: new Set(["b", "c"]),
            })
        ).toEqual(["a"]);
    });

    it("returns only the active id when it is the sole selection", () => {
        expect(
            resolveCrossColumnDragTaskIds({
                activeId: "a",
                selectedIds: new Set(["a"]),
            })
        ).toEqual(["a"]);
    });

    it("returns the full selection when dragging a selected card in a multi-select", () => {
        expect(
            resolveCrossColumnDragTaskIds({
                activeId: "b",
                selectedIds: new Set(["a", "b", "c"]),
            }).toSorted()
        ).toEqual(["a", "b", "c"]);
    });
});

describe("isSelectionDrag", () => {
    it.each([
        {
            draggedTaskId: "a",
            expected: true,
            title: "is a selection drag when a selected card of a 2-card selection is dragged",
        },
        {
            draggedTaskId: "c",
            expected: false,
            title: "is no selection drag when an unselected card is dragged",
        },
        {
            draggedTaskId: undefined,
            expected: false,
            title: "is no selection drag when no card is dragged",
        },
    ])("$title", ({ draggedTaskId, expected }) => {
        expect(
            isSelectionDrag({ draggedTaskId, selectedIds: new Set(["a", "b"]) })
        ).toBe(expected);
    });

    it("is no selection drag when the only selected card is dragged", () => {
        expect(
            isSelectionDrag({ draggedTaskId: "a", selectedIds: new Set(["a"]) })
        ).toBe(false);
    });
});
