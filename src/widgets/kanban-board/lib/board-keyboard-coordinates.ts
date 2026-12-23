import { KeyboardCode, type KeyboardCoordinateGetter } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

type DropTargetType = "column" | "column-tasks" | "task";

/**
 * Where an arrow key may move a keyboard drag on the Board: a column among
 * columns; a card among cards, and across columns also onto an empty
 * column's task list. A column's task list starts just above its first card,
 * so on Up or Down it would be the nearest target and the card would never
 * reach the next card.
 */
export function boardKeyboardTargetTypes(
    activeType: string | undefined,
    code: string
): DropTargetType[] {
    if (activeType === "column") return ["column"];
    return code === KeyboardCode.Left || code === KeyboardCode.Right
        ? ["task", "column-tasks"]
        : ["task"];
}

/**
 * dnd-kit's sortable arrow-key moves, among `boardKeyboardTargetTypes`. Up
 * and Down stay in the dragged card's column, the one under its middle:
 * dnd-kit's own pick the nearest card above or below in any column, so the
 * last card of a short column went on to the next column's (and changed
 * status). Left and Right change column.
 */
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (
    event,
    arguments_
) => {
    const { active, collisionRect, droppableContainers, droppableRects } =
        arguments_.context;
    const types: string[] = boardKeyboardTargetTypes(
        active?.data.current?.type as string | undefined,
        event.code
    );
    const vertical =
        event.code === KeyboardCode.Down || event.code === KeyboardCode.Up;
    const middle = collisionRect
        ? collisionRect.left + collisionRect.width / 2
        : undefined;
    const rects = new Map(
        [...droppableRects].filter(
            ([id, rect]) =>
                types.includes(
                    String(droppableContainers.get(id)?.data.current?.type)
                ) &&
                (!vertical ||
                    middle === undefined ||
                    (rect.left <= middle && middle <= rect.right))
        )
    );
    return sortableKeyboardCoordinates(event, {
        ...arguments_,
        context: { ...arguments_.context, droppableRects: rects },
    });
};
