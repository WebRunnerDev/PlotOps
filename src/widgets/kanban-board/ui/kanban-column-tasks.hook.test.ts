import {
    type CollisionDetection,
    DndContext,
    MouseSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useBoardTaskSelectionStore } from "@/features/tasks";

import { KanbanColumnTasks } from "./kanban-column-tasks";

/**
 * A card's content, counted: every render of a card's TaskCard lands in
 * `contentRenders`. The real one needs the whole app's providers, and what is
 * measured is whether the board renders it again, not what it shows.
 */
const contentRenders = vi.hoisted(() => [] as string[]);

vi.mock("@/features/tasks/ui", async () => {
    const { createElement: element } = await import("react");
    return {
        TASK_CARD_OPEN_FOCUS_RING_CLASS: "",
        TaskCard: ({ task }: { task: Task }) => {
            contentRenders.push(task.id);
            return element("span", { "data-card": task.id }, task.title);
        },
    };
});

const BOARD_ID = "board-1";

function task(id: string): Task {
    return {
        boardId: BOARD_ID,
        createdAt: "2026-12-01T00:00:00.000Z",
        id,
        key: `TASK-${id}`,
        status: "todo",
        title: `Task ${id}`,
        type: "task",
    };
}

const TASKS = ["a", "b", "c", "d"].map((id) => task(id));
const NO_LABELS = new Map();

/**
 * happy-dom lays nothing out, so every rect is empty: past x = 50 the dragged
 * card is over card "c", before it over nothing.
 */
const overCardCPastX50: CollisionDetection = ({ collisionRect }) =>
    collisionRect.left > 50 ? [{ id: "c" }] : [];

/**
 * The board's part of a drag, as `KanbanBoard` plays it: it learns the
 * dragged Task on drag start and passes it down; a drag of a card from a
 * multi-selection is a selection drag.
 */
function DragBoard({
    onOver,
    scrollElement,
}: {
    onOver: (id: string | undefined) => void;
    scrollElement: HTMLDivElement;
}) {
    const sensors = useSensors(useSensor(MouseSensor));
    const [draggedTaskId, setDraggedTaskId] = useState<string>();
    const selection = useBoardTaskSelectionStore((state) => state.selectedIds);
    return createElement(
        DndContext,
        {
            collisionDetection: overCardCPastX50,
            onDragEnd: () => setDraggedTaskId(undefined),
            onDragOver: (event) =>
                onOver(event.over ? String(event.over.id) : undefined),
            onDragStart: (event) => setDraggedTaskId(String(event.active.id)),
            sensors,
        },
        createElement(KanbanColumnTasks, {
            boardId: BOARD_ID,
            canDrag: true,
            draggedTaskId,
            labelsByTaskId: NO_LABELS,
            scrollElement,
            selectionDragging:
                draggedTaskId !== undefined &&
                selection.has(draggedTaskId) &&
                selection.size > 1,
            selectionEnabled: true,
            showSprintBadge: false,
            tasks: TASKS,
            withinColumnDragEnabled: true,
        })
    );
}

function mountColumn() {
    const scrollElement = document.createElement("div");
    Object.defineProperty(scrollElement, "clientHeight", { value: 2000 });
    Object.defineProperty(scrollElement, "clientWidth", { value: 300 });
    document.body.append(scrollElement);
    const overs: (string | undefined)[] = [];
    const view = render(
        createElement(DragBoard, {
            onOver: (id) => overs.push(id),
            scrollElement,
        })
    );
    const card = (id: string) => {
        const content = view.container.querySelector(`[data-card="${id}"]`);
        if (!content?.parentElement) throw new Error(`no card ${id}`);
        return content.parentElement;
    };
    return { card, overs };
}

function moveTo(clientX: number) {
    act(() => {
        fireEvent.mouseMove(document, { clientX, clientY: 0 });
    });
}

function startDragOf(card: HTMLElement) {
    fireEvent.mouseDown(card, { button: 0, clientX: 0, clientY: 0 });
}

afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    contentRenders.length = 0;
    useBoardTaskSelectionStore.setState({
        anchorTaskId: null,
        boardId: null,
        selectedIds: new Set(),
    });
});

describe("a Kanban column during a card drag", () => {
    it("does not render the other cards again while the dragged card moves and passes over a card", () => {
        const column = mountColumn();
        startDragOf(column.card("a"));
        contentRenders.length = 0;

        moveTo(10);
        moveTo(20);
        moveTo(100);
        moveTo(120);

        expect(column.overs, "the drag passed over card c").toContain("c");
        expect(contentRenders.filter((id) => id !== "a")).toEqual([]);
    });

    it("shows the dragged card as dragged and no other card", () => {
        const column = mountColumn();
        startDragOf(column.card("a"));
        moveTo(100);

        expect(column.card("a").className).toContain("opacity-40");
        expect(column.card("b").className).not.toContain("opacity-40");
        expect(column.card("c").className).not.toContain("opacity-40");
    });

    it("shows the other cards of a multi-selection as dragged along", () => {
        useBoardTaskSelectionStore.setState({
            boardId: BOARD_ID,
            selectedIds: new Set(["a", "c"]),
        });
        const column = mountColumn();
        startDragOf(column.card("a"));
        moveTo(100);

        expect(column.card("c").className).toContain("opacity-40");
        expect(column.card("b").className).not.toContain("opacity-40");
    });
});
