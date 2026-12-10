import { describe, expect, it } from "vitest";

import {
    shouldCancelOpenKeyUpClick,
    shouldOpenTaskFromKeyboard,
} from "./should-open-task-from-keyboard";

describe("shouldOpenTaskFromKeyboard", () => {
    it("opens on Enter when not dragging", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Enter" }, false)).toBe(true);
    });

    it("opens on Space when not dragging", () => {
        expect(shouldOpenTaskFromKeyboard({ key: " " }, false)).toBe(true);
    });

    it("does not open while dragging", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Enter" }, true)).toBe(false);
    });

    it("ignores other keys", () => {
        expect(shouldOpenTaskFromKeyboard({ key: "Escape" }, false)).toBe(
            false
        );
    });
});

describe("shouldCancelOpenKeyUpClick", () => {
    it("cancels the click Space makes on key up, after key down opened the Task", () => {
        expect(shouldCancelOpenKeyUpClick({ key: " " })).toBe(true);
    });

    it.each(["Enter", "Escape", "a"])(
        "leaves key up of %s alone: it makes no click",
        (key) => {
            expect(shouldCancelOpenKeyUpClick({ key })).toBe(false);
        }
    );
});
