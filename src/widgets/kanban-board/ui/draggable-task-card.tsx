import type { KeyboardEvent, MouseEvent } from "react";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
} from "react";
import { useTranslation } from "react-i18next";

import type { ProjectLabel } from "@/features/labels";

import { type Task, useTasksUiStore } from "@/entities/task";
import {
    isBoardMultiSelectModifier,
    shouldPreventBoardTaskTextSelection,
    type SubtaskProgress,
    type TaskCardEpic,
    useBoardTaskSelectionStore,
} from "@/features/tasks";
import { TASK_CARD_OPEN_FOCUS_RING_CLASS, TaskCard } from "@/features/tasks/ui";
import { shouldCancelOpenKeyUpClick } from "@/shared/lib/keyboard-drag";
import { cn } from "@/shared/lib/utils";
import { preloadRichTextEditor } from "@/shared/ui/rich-text-editor";
import { gateDragListeners } from "@/widgets/kanban-board/model/gate-drag-pointer-down";
import { shouldOpenTaskFromKeyboard } from "@/widgets/kanban-board/model/should-open-task-from-keyboard";
import { shouldOpenTaskFromPointer } from "@/widgets/kanban-board/model/should-open-task-from-pointer";

type DraggableTaskCardProperties = {
    boardId: string;
    canDrag: boolean;
    columnTaskIds: readonly string[];
    epic?: TaskCardEpic;
    isDone: boolean;
    labels: ProjectLabel[];
    /** A card of this board's multi-selection is being dragged. */
    selectionDragging: boolean;
    selectionEnabled: boolean;
    sprintBadge?: string;
    subtaskProgress?: SubtaskProgress;
    task: Task;
};

/**
 * The card's content renders again only when its own props change: dnd-kit
 * renders every card on each step of a drag, and the content is most of the
 * card's cost (TASK-209).
 */
const MemoTaskCard = memo(TaskCard);

/**
 * A board card. Memoized, and reads no drag context: the drag state it needs
 * comes as `selectionDragging`, so a step of a drag renders only the cards
 * dnd-kit itself updates, and their content not at all (TASK-209).
 */
export const DraggableTaskCard = memo(function DraggableTaskCard({
    boardId,
    canDrag,
    columnTaskIds,
    epic,
    isDone,
    labels,
    selectionDragging,
    selectionEnabled,
    sprintBadge,
    subtaskProgress,
    task,
}: DraggableTaskCardProperties) {
    const { t } = useTranslation("board");
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const selectedIds = useBoardTaskSelectionStore(
        (state) => state.selectedIds
    );
    const storeBoardId = useBoardTaskSelectionStore((state) => state.boardId);
    const toggleTask = useBoardTaskSelectionStore((state) => state.toggleTask);
    const selectRangeInColumn = useBoardTaskSelectionStore(
        (state) => state.selectRangeInColumn
    );
    const suppressOpenAfterDrag = useRef(false);
    const singleClickTimer = useRef<null | ReturnType<typeof setTimeout>>(null);
    const {
        attributes,
        isDragging,
        listeners,
        setActivatorNodeRef,
        setNodeRef,
        transform,
        transition,
    } = useSortable({
        data: { status: task.status, type: "task" },
        disabled: !canDrag,
        id: task.id,
    });

    const isSelected =
        selectionEnabled &&
        storeBoardId === boardId &&
        selectedIds.has(task.id);
    const selectionActive =
        selectionEnabled && storeBoardId === boardId && selectedIds.size > 0;
    const multiDragGhost = isSelected && !isDragging && selectionDragging;

    useEffect(() => {
        if (isDragging) {
            suppressOpenAfterDrag.current = true;
            return;
        }

        if (!suppressOpenAfterDrag.current) return;

        const clear = globalThis.setTimeout(() => {
            suppressOpenAfterDrag.current = false;
        }, 0);
        return () => globalThis.clearTimeout(clear);
    }, [isDragging]);

    useEffect(() => {
        return () => {
            if (singleClickTimer.current !== null) {
                globalThis.clearTimeout(singleClickTimer.current);
            }
        };
    }, []);

    const cancelPendingSingleClick = () => {
        if (singleClickTimer.current === null) return;
        globalThis.clearTimeout(singleClickTimer.current);
        singleClickTimer.current = null;
    };

    const openTaskDrawer = useCallback(() => {
        selectTask(task.id);
    }, [selectTask, task.id]);

    const handleCardDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        cancelPendingSingleClick();
        if (
            !shouldOpenTaskFromPointer(
                isDragging,
                suppressOpenAfterDrag.current
            )
        ) {
            return;
        }
        openTaskDrawer();
    };

    const handleCardClick = (event: MouseEvent<HTMLDivElement>) => {
        if (
            !shouldOpenTaskFromPointer(
                isDragging,
                suppressOpenAfterDrag.current
            )
        ) {
            return;
        }

        if (selectionEnabled) {
            if (event.shiftKey) {
                cancelPendingSingleClick();
                selectRangeInColumn(boardId, columnTaskIds, task.id);
                return;
            }
            if (isBoardMultiSelectModifier(event)) {
                cancelPendingSingleClick();
                toggleTask(boardId, task.id);
                return;
            }
            if (selectionActive) {
                cancelPendingSingleClick();
                singleClickTimer.current = globalThis.setTimeout(() => {
                    singleClickTimer.current = null;
                    toggleTask(boardId, task.id);
                }, 250);
                return;
            }
        }

        openTaskDrawer();
    };

    const onOpenKeyDown = useCallback(
        (event: KeyboardEvent<HTMLButtonElement>) => {
            if (!shouldOpenTaskFromKeyboard(event, { canDrag, isDragging })) {
                return;
            }
            event.preventDefault();
            openTaskDrawer();
        },
        [canDrag, isDragging, openTaskDrawer]
    );

    // Read through a ref: the ids change on every step of a drag that touches
    // the column, and as a dependency of `selection` they would render each
    // card's content again (TASK-209).
    const latestColumnTaskIds = useRef(columnTaskIds);
    useLayoutEffect(() => {
        latestColumnTaskIds.current = columnTaskIds;
    }, [columnTaskIds]);

    const toggleLabel = t("selection.toggleTask", { key: task.key });
    const selection = useMemo(
        () =>
            selectionEnabled
                ? {
                      checked: isSelected,
                      forceVisible: selectionActive,
                      onCheckedChange: () => {
                          toggleTask(boardId, task.id);
                      },
                      onRangeSelect: () => {
                          selectRangeInColumn(
                              boardId,
                              latestColumnTaskIds.current,
                              task.id
                          );
                      },
                      toggleLabel,
                  }
                : undefined,
        [
            boardId,
            isSelected,
            selectionActive,
            selectionEnabled,
            selectRangeInColumn,
            task.id,
            toggleLabel,
            toggleTask,
        ]
    );

    const dragListeners = canDrag ? gateDragListeners(listeners) : undefined;

    const handleCardMouseDown = (event: MouseEvent<HTMLDivElement>) => {
        if (
            shouldPreventBoardTaskTextSelection({
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                selectionActive,
                selectionEnabled,
                shiftKey: event.shiftKey,
            })
        ) {
            event.preventDefault();
        }
    };

    return (
        // Not a button itself: the title inside TaskCard is the card's open
        // button, so the checkbox and PR link are its siblings, not its
        // children. dnd-kit's attributes stay off the card (they would make
        // it a second focus stop); the open button is the keyboard drag
        // handle and carries their instructions (TASK-255).
        <div
            className={cn(
                "group/task relative min-w-0 cursor-pointer select-none rounded-none outline-none transition-opacity duration-150",
                TASK_CARD_OPEN_FOCUS_RING_CLASS,
                (isDragging || multiDragGhost) &&
                    "opacity-40 ring-2 ring-inset ring-primary/50",
                // Inset ring: no ring-offset, so selection never grows card width.
                isSelected &&
                    !isDragging &&
                    !multiDragGhost &&
                    "ring-2 ring-inset ring-primary/60"
            )}
            onClick={handleCardClick}
            onDoubleClick={handleCardDoubleClick}
            onFocus={preloadRichTextEditor}
            onMouseDown={handleCardMouseDown}
            onPointerEnter={preloadRichTextEditor}
            ref={setNodeRef}
            style={{
                transform: CSS.Translate.toString(transform),
                transition,
            }}
            {...(dragListeners ?? undefined)}
        >
            <MemoTaskCard
                epic={epic}
                isDone={isDone}
                keyboardDragDescribedBy={
                    canDrag ? attributes["aria-describedby"] : undefined
                }
                keyboardDragHandleRef={
                    canDrag ? setActivatorNodeRef : undefined
                }
                labels={labels}
                onOpenKeyDown={onOpenKeyDown}
                onOpenKeyUp={cancelOpenKeyUpClick}
                selection={selection}
                sprintBadge={sprintBadge}
                subtaskProgress={subtaskProgress}
                task={task}
            />
        </div>
    );
});

function cancelOpenKeyUpClick(event: KeyboardEvent<HTMLButtonElement>) {
    if (shouldCancelOpenKeyUpClick(event)) {
        event.preventDefault();
    }
}
