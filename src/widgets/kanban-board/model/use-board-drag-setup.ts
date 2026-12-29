import { useSensor, useSensors } from "@dnd-kit/core";
import { useTranslation } from "react-i18next";

import {
    dragAnnouncements,
    HandleKeyboardSensor,
    KEYBOARD_DRAG_CODES,
    useDragAnnouncementMemory,
} from "@/shared/lib/keyboard-drag";
import { boardDragNames } from "@/widgets/kanban-board/lib/board-drag-names";
import { boardKeyboardCoordinates } from "@/widgets/kanban-board/lib/board-keyboard-coordinates";
import { resolveCrossColumnDragTaskIds } from "@/widgets/kanban-board/lib/selection-drag";
import {
    BoardMouseSensor,
    BoardTouchSensor,
} from "@/widgets/kanban-board/model/board-pointer-sensor";
import {
    resolveBoardMouseActivation,
    resolveBoardTouchActivation,
} from "@/widgets/kanban-board/model/resolve-board-drag-activation";

/**
 * The Board's drag sensors (mouse, touch, and the keyboard from a card's open
 * button or a column's handle, TASK-255) and what a screen reader hears
 * during a drag, for its DndContext. A selected card moves with the other
 * selected ones, which the announcements count.
 */
export function useBoardDragSetup(
    columns: ReadonlyArray<{ id: string; name: string }>,
    tasks: ReadonlyArray<{ id: string; key: string; status: string }>,
    selectedIds: ReadonlySet<string>
) {
    const { t } = useTranslation("board");
    const memory = useDragAnnouncementMemory();
    const sensors = useSensors(
        useSensor(BoardMouseSensor, {
            activationConstraint: resolveBoardMouseActivation(),
        }),
        useSensor(BoardTouchSensor, {
            activationConstraint: resolveBoardTouchActivation(),
        }),
        useSensor(HandleKeyboardSensor, {
            coordinateGetter: boardKeyboardCoordinates,
            keyboardCodes: KEYBOARD_DRAG_CODES,
        })
    );
    const accessibility = {
        announcements: dragAnnouncements({
            countOf: (active) =>
                active.data.current?.type === "task"
                    ? resolveCrossColumnDragTaskIds({
                          activeId: String(active.id),
                          selectedIds,
                      }).length
                    : 1,
            memory,
            placeOf: (active) =>
                active.data.current?.status as string | undefined,
            ...boardDragNames({ columns, t, tasks }),
            t,
        }),
        screenReaderInstructions: { draggable: t("dnd.boardInstructions") },
    };
    return { accessibility, sensors };
}
