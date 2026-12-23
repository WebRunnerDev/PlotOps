import { describe, expect, it } from "vitest";

import { boardKeyboardTargetTypes } from "./board-keyboard-coordinates";

describe("boardKeyboardTargetTypes", () => {
    it.each(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"])(
        "moves a column only among columns on %s",
        (code) => {
            expect(boardKeyboardTargetTypes("column", code)).toEqual([
                "column",
            ]);
        }
    );

    // A column's task list starts just above its first card: on Up or Down
    // the list would be the nearest target and the card would not move.
    it.each(["ArrowDown", "ArrowUp"])(
        "moves a card only among cards on %s",
        (code) => {
            expect(boardKeyboardTargetTypes("task", code)).toEqual(["task"]);
        }
    );

    it.each(["ArrowLeft", "ArrowRight"])(
        "moves a card to a card or an empty column's task list on %s",
        (code) => {
            expect(boardKeyboardTargetTypes("task", code)).toEqual([
                "task",
                "column-tasks",
            ]);
        }
    );
});
