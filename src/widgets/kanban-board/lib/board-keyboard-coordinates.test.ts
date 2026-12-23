// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import {
    boardKeyboardCoordinates,
    boardKeyboardTargetTypes,
} from "./board-keyboard-coordinates";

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

/** A card's drop target and rect, as dnd-kit measures it. */
function card(id: string, left: number, top: number) {
    return {
        container: {
            data: { current: { type: "task" } },
            disabled: false,
            id,
            node: { current: document.createElement("div") },
        },
        rect: {
            bottom: top + 50,
            height: 50,
            left,
            right: left + 200,
            top,
            width: 200,
        },
    };
}

/** Context for the keyboard coordinate getter, with `activeId` dragged. */
function dragContext(cards: ReturnType<typeof card>[], activeId: string) {
    const containers = new Map(
        cards.map((item) => [item.container.id, item.container])
    );
    const active = cards.find((item) => item.container.id === activeId);
    if (!active) throw new Error(`no card ${activeId}`);
    return {
        active: { data: active.container.data, id: activeId },
        collisionRect: active.rect,
        droppableContainers: Object.assign(containers, {
            getEnabled: () => [...containers.values()],
        }),
        droppableRects: new Map(
            cards.map((item) => [item.container.id, item.rect])
        ),
        over: { id: activeId },
        scrollableAncestors: [],
    };
}

function press(code: string, context: ReturnType<typeof dragContext>) {
    return boardKeyboardCoordinates(new KeyboardEvent("keydown", { code }), {
        active: context.active.id,
        context,
        currentCoordinates: {
            x: context.collisionRect.left,
            y: context.collisionRect.top,
        },
    } as unknown as Parameters<typeof boardKeyboardCoordinates>[1]);
}

describe("boardKeyboardCoordinates", () => {
    // Column A (left 0) has two cards, column B (left 220) four, from
    // higher up and down past column A's.
    const cards = [
        card("a1", 0, 100),
        card("a2", 0, 160),
        card("b1", 220, 40),
        card("b2", 220, 100),
        card("b3", 220, 160),
        card("b4", 220, 220),
    ];

    it("keeps the last card of a short column where it is on ArrowDown", () => {
        expect(press("ArrowDown", dragContext(cards, "a2"))).toBeUndefined();
    });

    it("keeps the first card of a column where it is on ArrowUp, with a card higher up in the next column", () => {
        expect(press("ArrowUp", dragContext(cards, "a1"))).toBeUndefined();
    });

    it("moves a card down to the next card in its own column on ArrowDown", () => {
        expect(press("ArrowDown", dragContext(cards, "b2"))).toEqual({
            x: 220,
            y: 160,
        });
    });

    // The Board's drag overlay sits a few pixels left of the card it lifts:
    // then the next card down in the same column is "to the right" of it.
    it("moves a card to the next column on ArrowRight, not to the next card in its own column", () => {
        const context = dragContext(cards, "a1");
        const lifted = { ...context.collisionRect, left: -4, right: 196 };
        expect(
            press("ArrowRight", { ...context, collisionRect: lifted })
        ).toEqual({ x: 220, y: 100 });
    });
});
