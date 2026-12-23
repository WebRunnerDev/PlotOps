import type { Active, Over } from "@dnd-kit/core";

import { describe, expect, it } from "vitest";

import { dragAnnouncements, shouldCancelOpenKeyUpClick } from "./keyboard-drag";

function active(id: string, home?: string): Active {
    return {
        data: { current: { home } },
        id,
        rect: { current: { initial: null, translated: null } },
    };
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

const announcements = dragAnnouncements({
    homeOf: (item) => item.data.current?.home as string | undefined,
    nameOf: (id) => `name-${id}`,
    t,
    targetOf: (id) => `target-${id}`,
});

describe("dragAnnouncements", () => {
    it("says what was picked up", () => {
        expect(announcements.onDragStart({ active: active("a") })).toBe(
            'dnd.pickedUp {"name":"name-a"}'
        );
    });

    it("says nothing new over the item's own place", () => {
        expect(
            announcements.onDragOver({ active: active("a"), over: over("a") })
        ).toBeUndefined();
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
