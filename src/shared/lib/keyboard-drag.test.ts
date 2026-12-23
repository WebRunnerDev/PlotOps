import type { Active, Over } from "@dnd-kit/core";

import { describe, expect, it } from "vitest";

import { dragAnnouncements, shouldCancelOpenKeyUpClick } from "./keyboard-drag";

function active(id: string, home?: string, count?: number): Active {
    return {
        data: { current: { count, home } },
        id,
        rect: { current: { initial: null, translated: null } },
    };
}

function announcementsOfOneDrag() {
    return dragAnnouncements({
        countOf: (item) =>
            (item.data.current?.count as number | undefined) ?? 1,
        // A Backlog row starts in its Sprint; a Board card in its own place.
        homeOf: (item) =>
            (item.data.current?.home as string | undefined) ?? item.id,
        memory: { leftHome: false, startPlace: undefined },
        nameOf: (id) => `name-${id}`,
        placeOf: (item) => item.data.current?.status,
        t,
        targetOf: (id) => `target-${id}`,
    });
}

function over(id: string): Over {
    return {
        data: { current: {} },
        disabled: false,
        id,
        rect: { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0 },
    };
}

/** A `t` that shows the key and what was put into it. */
function t(key: string, options?: Record<string, unknown>) {
    return `${key} ${JSON.stringify(options)}`;
}

const announcements = announcementsOfOneDrag();

describe("dragAnnouncements", () => {
    it("says what was picked up", () => {
        expect(announcements.onDragStart({ active: active("a") })).toBe(
            'dnd.pickedUp {"name":"name-a"}'
        );
    });

    it("says nothing new over the item's own place right after pick-up", () => {
        const drag = announcementsOfOneDrag();
        drag.onDragStart({ active: active("a") });
        expect(
            drag.onDragOver({ active: active("a"), over: over("a") })
        ).toBeUndefined();
    });

    it("says the item is back when the drag returns to its own place", () => {
        const drag = announcementsOfOneDrag();
        drag.onDragStart({ active: active("a") });
        drag.onDragOver({ active: active("a"), over: over("b") });
        expect(drag.onDragOver({ active: active("a"), over: over("a") })).toBe(
            'dnd.backHome {"name":"name-a"}'
        );
    });

    it("says the item is back when the drag returns to the place it started in", () => {
        const drag = announcementsOfOneDrag();
        const row = active("a", "sprint-1");
        drag.onDragStart({ active: row });
        drag.onDragOver({ active: row, over: over("sprint-2") });
        expect(drag.onDragOver({ active: row, over: over("sprint-1") })).toBe(
            'dnd.backHome {"name":"name-a"}'
        );
    });

    // A Board card moved into another status is over its own place there.
    it("says nothing new over the item's own place in another status", () => {
        const drag = announcementsOfOneDrag();
        const card = active("a");
        drag.onDragStart({ active: card });
        drag.onDragOver({ active: card, over: over("b") });
        const moved = { ...card, data: { current: { status: "done" } } };
        expect(
            drag.onDragOver({ active: moved, over: over("a") })
        ).toBeUndefined();
    });

    it("says nothing new over its own place right after a second pick-up", () => {
        const drag = announcementsOfOneDrag();
        drag.onDragStart({ active: active("a") });
        drag.onDragOver({ active: active("a"), over: over("b") });
        drag.onDragCancel({ active: active("a"), over: null });
        drag.onDragStart({ active: active("a") });
        expect(
            drag.onDragOver({ active: active("a"), over: over("a") })
        ).toBeUndefined();
    });

    it("names the dragged item and how many more move with it", () => {
        expect(
            announcements.onDragStart({ active: active("a", undefined, 3) })
        ).toBe(
            String.raw`dnd.pickedUp {"name":"dnd.several {\"count\":2,\"name\":\"name-a\"}"}`
        );
    });

    it("says nothing new over the place the drag started in", () => {
        expect(
            announcements.onDragOver({
                active: active("a", "sprint-1"),
                over: over("sprint-1"),
            })
        ).toBeUndefined();
    });

    it("names the place under the drag", () => {
        expect(
            announcements.onDragOver({
                active: active("a", "sprint-1"),
                over: over("sprint-2"),
            })
        ).toBe('dnd.over {"name":"name-a","target":"target-sprint-2"}');
    });

    it("says when nothing is under the drag", () => {
        expect(
            announcements.onDragOver({ active: active("a"), over: null })
        ).toBe('dnd.overNothing {"name":"name-a"}');
    });

    it("names the place of a drop", () => {
        expect(
            announcements.onDragEnd({ active: active("a"), over: over("b") })
        ).toBe('dnd.droppedAt {"name":"name-a","target":"target-b"}');
    });

    it("names no place for a drop where the drag started", () => {
        expect(
            announcements.onDragEnd({
                active: active("a", "sprint-1"),
                over: over("sprint-1"),
            })
        ).toBe('dnd.dropped {"name":"name-a"}');
    });

    it("says a cancelled drag was cancelled", () => {
        expect(
            announcements.onDragCancel({ active: active("a"), over: null })
        ).toBe('dnd.cancelled {"name":"name-a"}');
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
