import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import {
    type Active,
    type Announcements,
    closestCorners,
    type DroppableContainer,
    KeyboardCode,
    type KeyboardCodes,
    type KeyboardCoordinateGetter,
    KeyboardSensor,
    type KeyboardSensorOptions,
    type Over,
    type UniqueIdentifier,
} from "@dnd-kit/core";
import { useState } from "react";

/**
 * Keyboard drag on the Board and in the Backlog (TASK-255): Space on a drag
 * handle picks its Task (or column) up, the arrow keys move it, Space or
 * Enter drops it, Escape or Tab cancels. Enter on a handle that is the
 * Task's open button still opens the Task: only Space picks up.
 */

/** Set on the one element of a draggable whose Space starts a keyboard drag. */
export const KEYBOARD_DRAG_HANDLE_ATTRIBUTE = "data-keyboard-drag-handle";

export const KEYBOARD_DRAG_CODES: KeyboardCodes = {
    cancel: [KeyboardCode.Esc, KeyboardCode.Tab],
    end: [KeyboardCode.Space, KeyboardCode.Enter],
    start: [KeyboardCode.Space],
};

const [keyboardActivator] = KeyboardSensor.activators;

/** Whether the current drag has been away from where it started, and where that was. */
type DragAnnouncementMemory = { leftHome: boolean; startPlace: unknown };

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * dnd-kit's KeyboardSensor, started only from an element that carries
 * `KEYBOARD_DRAG_HANDLE_ATTRIBUTE`. A draggable's listeners sit on its whole
 * card or row, so Space on any other control in it (a checkbox, the Estimate
 * picker, a PR link) keeps its own meaning.
 */
export class HandleKeyboardSensor extends KeyboardSensor {
    static override activators = [
        {
            eventName: "onKeyDown" as const,
            handler: (
                event: ReactKeyboardEvent,
                options: KeyboardSensorOptions,
                context: Parameters<
                    NonNullable<typeof keyboardActivator>["handler"]
                >[2]
            ) =>
                isKeyboardDragHandle(event.target) &&
                (keyboardActivator?.handler(event, options, context) ?? false),
        },
    ];
}

/**
 * What a screen reader hears during a drag, in the app's language (dnd-kit's
 * own are English). `nameOf` names what is dragged, `targetOf` where it is;
 * `countOf` says how many items move with the drag (a selection), named as
 * the dragged one "and N more". `homeOf` is where a drag starts when that is
 * not the dragged item's own drop target (a Backlog row starts in its
 * Sprint). Over home right after pick-up nothing new is said, as "Picked
 * up" said it; back over home after leaving it, the item is said to be back.
 * `placeOf` tells where home is when it moves with the item: a Board card
 * moved into another status is over its own place there, which is not where
 * it began, so nothing new is said (what it is over was said).
 *
 * dnd-kit reads the announcements a render builds, so whether the drag has
 * left home is kept in `memory`, an object that outlives renders
 * (`useDragAnnouncementMemory`).
 */
export function dragAnnouncements({
    countOf = () => 1,
    homeOf = (active) => active.id,
    memory,
    nameOf,
    placeOf = () => {},
    t,
    targetOf,
}: {
    countOf?: (active: Active) => number;
    homeOf?: (active: Active) => undefined | UniqueIdentifier;
    memory: DragAnnouncementMemory;
    nameOf: (id: UniqueIdentifier) => string | undefined;
    placeOf?: (active: Active) => unknown;
    t: Translate;
    targetOf: (id: UniqueIdentifier) => string | undefined;
}): Announcements {
    const name = (active: Active) => {
        const own = nameOf(active.id) ?? String(active.id);
        const more = countOf(active) - 1;
        return more > 0 ? t("dnd.several", { count: more, name: own }) : own;
    };
    const target = (id: UniqueIdentifier) => targetOf(id) ?? String(id);
    const isHome = (active: Active, over: null | Over) =>
        over !== null && over.id === homeOf(active);
    return {
        onDragCancel: ({ active }) =>
            t("dnd.cancelled", { name: name(active) }),
        onDragEnd: ({ active, over }) =>
            over && !isHome(active, over)
                ? t("dnd.droppedAt", {
                      name: name(active),
                      target: target(over.id),
                  })
                : t("dnd.dropped", { name: name(active) }),
        onDragOver: ({ active, over }) => {
            if (isHome(active, over)) {
                if (placeOf(active) !== memory.startPlace) return;
                if (!memory.leftHome) return;
                memory.leftHome = false;
                return t("dnd.backHome", { name: name(active) });
            }
            memory.leftHome = true;
            return over
                ? t("dnd.over", {
                      name: name(active),
                      target: target(over.id),
                  })
                : t("dnd.overNothing", { name: name(active) });
        },
        onDragStart: ({ active }) => {
            memory.leftHome = false;
            memory.startPlace = placeOf(active);
            return t("dnd.pickedUp", { name: name(active) });
        },
    };
}

/**
 * Arrow keys move a keyboard drag to the nearest drop target that way, onto
 * its top-left corner. For drop targets that are not sortable items (the
 * Backlog's Sprints, Backlog and Epics), where dnd-kit's
 * `sortableKeyboardCoordinates` finds nothing to move to.
 */
export function dropTargetKeyboardCoordinates(
    isTarget: (container: DroppableContainer) => boolean
): KeyboardCoordinateGetter {
    return (event, { context }) => {
        const { active, collisionRect, droppableContainers, droppableRects } =
            context;
        if (!isArrowKey(event.code)) return;
        event.preventDefault();
        if (!active || !collisionRect) return;

        const ahead = droppableContainers.getEnabled().filter((container) => {
            const rect = droppableRects.get(container.id);
            if (!rect || !isTarget(container)) return false;
            switch (event.code) {
                case KeyboardCode.Down: {
                    return rect.top > collisionRect.top;
                }
                case KeyboardCode.Left: {
                    return rect.left < collisionRect.left;
                }
                case KeyboardCode.Right: {
                    return rect.left > collisionRect.left;
                }
                default: {
                    return rect.top < collisionRect.top;
                }
            }
        });
        const nearest = closestCorners({
            active,
            collisionRect,
            droppableContainers: ahead,
            droppableRects,
            pointerCoordinates: null,
        })
            .map((collision) => collision.id)
            .find((id) => id !== context.over?.id);
        const rect =
            nearest === undefined ? undefined : droppableRects.get(nearest);
        return rect ? { x: rect.left, y: rect.top } : undefined;
    };
}

/**
 * Space clicks a button on key up, and Firefox does so even when key down
 * was cancelled. A keyboard drag handle opens its Task or picks it up on key
 * down, so its Space key up is cancelled: else that click reaches the card
 * or row and opens the Task, or, with another card selected, toggles
 * selection as well. Enter clicks on key down, which the handle's own key
 * down handling already cancels.
 */
export function shouldCancelOpenKeyUpClick(event: { key: string }): boolean {
    return event.key === " ";
}

/** A `memory` for `dragAnnouncements` that lasts as long as the component. */
export function useDragAnnouncementMemory(): DragAnnouncementMemory {
    const [memory] = useState<DragAnnouncementMemory>(() => ({
        leftHome: false,
        startPlace: undefined,
    }));
    return memory;
}

function isArrowKey(code: string): boolean {
    return (
        code === KeyboardCode.Down ||
        code === KeyboardCode.Left ||
        code === KeyboardCode.Right ||
        code === KeyboardCode.Up
    );
}

function isKeyboardDragHandle(target: EventTarget | null): boolean {
    return (
        target instanceof Element &&
        target.hasAttribute(KEYBOARD_DRAG_HANDLE_ATTRIBUTE)
    );
}
