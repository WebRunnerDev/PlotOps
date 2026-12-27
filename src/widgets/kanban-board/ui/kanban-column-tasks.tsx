import {
    SortableContext,
    type SortingStrategy,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useMemo, useState } from "react";

import type { Task } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";
import type { SubtaskProgress, TaskCardEpic } from "@/features/tasks";

import { pinnedRangeExtractor } from "@/widgets/kanban-board/lib/pinned-range-extractor";

import { DraggableTaskCard } from "./draggable-task-card";

/** A middling card; each one is measured once it mounts. */
const CARD_ESTIMATE_PX = 150;
const CARD_OVERSCAN = 4;
/** Hairline between cards and around the list. */
const CARD_GAP_PX = 1;

const NO_LABELS: ProjectLabel[] = [];

/** Keeps cards draggable across columns without within-column gap preview. */
const staticTaskSortingStrategy: SortingStrategy = () => null;

type KanbanColumnTasksProperties = {
    boardId: string;
    canDrag: boolean;
    /** The Task being dragged, on any column; absent when none is. */
    draggedTaskId?: string;
    epicByTaskId?: ReadonlyMap<string, TaskCardEpic>;
    /** This is a Done column. */
    isDone: boolean;
    labelsByTaskId: ReadonlyMap<string, ProjectLabel[]>;
    /** The column's scroll container, once it is mounted. */
    scrollElement: HTMLDivElement | null;
    /** A card of this board's multi-selection is being dragged. */
    selectionDragging: boolean;
    selectionEnabled: boolean;
    showSprintBadge: boolean;
    sprintNameById?: ReadonlyMap<string, string>;
    subtaskProgressByTaskId?: ReadonlyMap<string, SubtaskProgress>;
    tasks: Task[];
    withinColumnDragEnabled: boolean;
};

/**
 * A column's cards. Only those near the visible part are mounted (BUG-349):
 * each card is a dnd-kit draggable and drop target, and all of them render
 * again on every step of a drag. Dragging and range selection still work on
 * the whole column, through `columnTaskIds`.
 *
 * The drag state comes from the board as props, never from `useDndContext`:
 * that context changes on every pointer move, and each change would render
 * the column and its cards again (TASK-209).
 */
export function KanbanColumnTasks({
    boardId,
    canDrag,
    draggedTaskId,
    epicByTaskId,
    isDone,
    labelsByTaskId,
    scrollElement,
    selectionDragging,
    selectionEnabled,
    showSprintBadge,
    sprintNameById,
    subtaskProgressByTaskId,
    tasks,
    withinColumnDragEnabled,
}: KanbanColumnTasksProperties) {
    const [lastFocusedTaskId, setLastFocusedTaskId] = useState<string>();
    const columnTaskIds = useMemo(() => tasks.map((task) => task.id), [tasks]);

    const draggedIndex =
        draggedTaskId === undefined ? -1 : columnTaskIds.indexOf(draggedTaskId);
    const focusedIndex =
        lastFocusedTaskId === undefined
            ? -1
            : columnTaskIds.indexOf(lastFocusedTaskId);
    const rangeExtractor = useMemo(
        () => pinnedRangeExtractor([draggedIndex, focusedIndex]),
        [draggedIndex, focusedIndex]
    );
    const getItemKey = useCallback(
        (index: number) => columnTaskIds[index] ?? index,
        [columnTaskIds]
    );

    const virtualizer = useVirtualizer({
        count: tasks.length,
        estimateSize: () => CARD_ESTIMATE_PX,
        gap: CARD_GAP_PX,
        getItemKey,
        getScrollElement: () => scrollElement,
        overscan: CARD_OVERSCAN,
        paddingEnd: CARD_GAP_PX,
        paddingStart: CARD_GAP_PX,
        rangeExtractor,
    });

    return (
        <SortableContext
            items={columnTaskIds}
            strategy={
                withinColumnDragEnabled
                    ? verticalListSortingStrategy
                    : staticTaskSortingStrategy
            }
        >
            <div
                className="relative shrink-0"
                style={{ height: virtualizer.getTotalSize() }}
            >
                {virtualizer.getVirtualItems().map((item) => {
                    const task = tasks[item.index];
                    if (!task) return;
                    return (
                        <div
                            className="absolute inset-x-px"
                            data-index={item.index}
                            key={item.key}
                            onFocus={() => setLastFocusedTaskId(task.id)}
                            ref={virtualizer.measureElement}
                            style={{ top: item.start }}
                        >
                            <DraggableTaskCard
                                boardId={boardId}
                                canDrag={canDrag}
                                columnTaskIds={columnTaskIds}
                                epic={epicByTaskId?.get(task.id)}
                                isDone={isDone}
                                labels={
                                    labelsByTaskId.get(task.id) ?? NO_LABELS
                                }
                                selectionDragging={selectionDragging}
                                selectionEnabled={selectionEnabled}
                                sprintBadge={
                                    showSprintBadge && task.sprintId
                                        ? sprintNameById?.get(task.sprintId)
                                        : undefined
                                }
                                subtaskProgress={subtaskProgressByTaskId?.get(
                                    task.id
                                )}
                                task={task}
                            />
                        </div>
                    );
                })}
            </div>
        </SortableContext>
    );
}
