import { describe, expect, it } from "vitest";

import {
    shouldCancelOpenKeyUpClick,
    shouldOpenTaskFromKeyboard,
} from "./should-open-task-from-keyboard";

describe("shouldOpenTaskFromKeyboard", () => {
    const idle = { canDrag: false, isDragging: false };
    const draggable = { canDrag: true, isDragging: false };

    it("opens on Enter when not dragging", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Enter" }, idle)).toBe(true);
    });

    it("opens on Enter on a card that can be dragged", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Enter" }, draggable)).toBe(
            true
        );
    });

    it("opens on Space on a card that cannot be dragged", () => {
        expect(shouldOpenTaskFromKeyboard({ key: " " }, idle)).toBe(true);
    });

    it("leaves Space on a card that can be dragged to pick it up", () => {
        expect(shouldOpenTaskFromKeyboard({ key: " " }, draggable)).toBe(false);
    });

    it("does not open while dragging", () => {
        expect(
            shouldOpenTaskFromKeyboard(
                { key: "Enter" },
                { canDrag: true, isDragging: true }
            )
        ).toBe(false);
    });

    it("ignores other keys", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Escape" }, idle)).toBe(false);
    });
});

describe("shouldCancelOpenKeyUpClick", () => {
    it("cancels the click Space makes on key up, after key down opened the Task or picked it up", () => {
        expect(shouldCancelOpenKeyUpClick({ key: " " })).toBe(true);
    });

    it.each(["Enter", "Escape", "a"])(
        "leaves key up of %s alone: it makes no click",
        (key) => {
            expect(shouldCancelOpenKeyUpClick({ key })).toBe(false);
        }
    );
});
