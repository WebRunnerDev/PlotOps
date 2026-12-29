import { DndContext, MouseSensor, useSensor, useSensors } from "@dnd-kit/core";
import {
    act,
    cleanup,
    fireEvent,
    render,
    within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { SprintTaskTable } from "./sprint-task-table";

/** One `t` for every render, as react-i18next gives a mounted page. */
function translate(key: string) {
    return key;
}

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ i18n: { language: "en" }, t: translate }),
}));

const TASK: Task = {
    boardId: "board-1",
    createdAt: "2026-12-01T00:00:00.000Z",
    id: "a",
    key: "FEAT-1",
    status: "todo",
    title: "Wire guest sign-in CTA",
    type: "task",
};

const TASKS = [TASK];
const COLUMNS = [
    { id: "todo", isDone: false, name: "To do" },
    { id: "done", isDone: true, name: "Done" },
];
const NO_LABELS: never[] = [];
const NO_SELECTION = {};
const ignore = () => {};

/**
 * The Backlog's part of a drag, as `BacklogPlanner` plays it: drag start sets
 * the dragged Tasks, and every render passes a new Estimate handler while
 * the Tasks, columns and Labels stay the same.
 */
function DragBacklog() {
    const sensors = useSensors(useSensor(MouseSensor));
    const [draggingTaskIds, setDraggingTaskIds] = useState<string[]>([]);
    return createElement(
        DndContext,
        {
            onDragStart: (event) =>
                setDraggingTaskIds([String(event.active.id)]),
            sensors,
        },
        createElement(SprintTaskTable, {
            canManage: true,
            columns: COLUMNS,
            containerId: "drop:sprint:s1",
            draggingTaskIds,
            labels: NO_LABELS,
            onEstimateChange: () => {},
            onOpenTask: ignore,
            onRowSelectionChange: ignore,
            rowSelection: NO_SELECTION,
            tasks: TASKS,
        })
    );
}

function renderOverdueIn(status: string) {
    return render(
        createElement(
            DndContext,
            null,
            createElement(SprintTaskTable, {
                canManage: true,
                columns: COLUMNS,
                containerId: "drop:sprint:s1",
                draggingTaskIds: [],
                labels: NO_LABELS,
                onRowSelectionChange: ignore,
                rowSelection: NO_SELECTION,
                tasks: [{ ...TASK, deadline: "2026-01-05", status }],
            })
        )
    );
}

afterEach(() => {
    cleanup();
});

describe("a Backlog row's Deadline in the past", () => {
    it("is overdue on a Task that is not done", () => {
        const view = renderOverdueIn("todo");

        expect(
            view.queryAllByText("filters.deadline.overdue")
        ).not.toHaveLength(0);
    });

    it("is not overdue on a done Task", () => {
        const view = renderOverdueIn("done");

        expect(view.queryAllByText("Jan 5")).not.toHaveLength(0);
        expect(view.queryAllByText("filters.deadline.overdue")).toHaveLength(0);
    });
});

describe("a Backlog row during a drag", () => {
    it("keeps the title button it had before the drag started", () => {
        const view = render(createElement(DragBacklog));
        const row = view.container.querySelector("tbody tr");
        if (!(row instanceof HTMLElement)) throw new TypeError("no row");
        const title = within(row).getByRole("button", { name: TASK.title });
        const keyCell = row.querySelectorAll("td")[1];
        if (!keyCell) throw new Error("no key cell");

        fireEvent.mouseDown(keyCell, { button: 0, clientX: 0, clientY: 0 });
        act(() => {
            fireEvent.mouseMove(document, { clientX: 40, clientY: 40 });
        });

        expect(row.className, "the drag started").toContain("opacity-40");
        expect(title.isConnected).toBe(true);
    });
});
