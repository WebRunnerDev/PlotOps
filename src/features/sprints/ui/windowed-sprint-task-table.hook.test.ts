import { DndContext } from "@dnd-kit/core";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { type ComponentProps, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { WindowedSprintTaskTable } from "./windowed-sprint-task-table";

/** One `t` for every render, as react-i18next gives a mounted page. */
function translate(key: string) {
    return key;
}

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ i18n: { language: "en" }, t: translate }),
}));

type Selection = ComponentProps<typeof WindowedSprintTaskTable>["rowSelection"];

const COLUMNS = [{ id: "todo", isDone: false, name: "To do" }];

function makeTasks(count: number): Task[] {
    return Array.from({ length: count }, (_, index) => ({
        boardId: "board-1",
        createdAt: "2026-12-01T00:00:00.000Z",
        id: `t${index + 1}`,
        key: `FEAT-${index + 1}`,
        status: "todo",
        title: `Task ${index + 1}`,
        type: "task",
    }));
}

/** A section as the Backlog page holds it, read from its wide-screen table. */
function renderSection({
    canManage = true,
    selected = {},
    tasks,
}: {
    canManage?: boolean;
    selected?: Selection;
    tasks: Task[];
}) {
    const latest = { selection: selected };
    function Section() {
        const [rowSelection, setRowSelection] = useState(selected);
        latest.selection = rowSelection;
        return createElement(
            DndContext,
            null,
            createElement(WindowedSprintTaskTable, {
                canManage,
                columns: COLUMNS,
                containerId: "drop:sprint:s1",
                draggingTaskIds: [],
                labels: [],
                onRowSelectionChange: setRowSelection,
                resetKey: "board-1",
                rowSelection,
                tasks,
            })
        );
    }
    const view = within(render(createElement(Section)).container);
    const table = within(view.getByRole("table"));
    const bodyRows = () => table.getAllByRole("row").slice(1);
    const selectAll = () =>
        table.getByRole("checkbox", { name: "sprints.selectAllInSection" });
    return {
        checkboxes: () => table.queryAllByRole("checkbox"),
        clickButton: (name: string) =>
            fireEvent.click(view.getByRole("button", { name })),
        clickRowCheckbox: (index: number) =>
            fireEvent.click(within(bodyRows()[index]!).getByRole("checkbox")),
        clickSelectAll: () => fireEvent.click(selectAll()),
        rowKeys: () =>
            bodyRows().map(
                (row) => within(row).getByText(/^FEAT-/).textContent
            ),
        rowStates: () => bodyRows().map((row) => row.dataset.state),
        selectAllState: () => selectAll().getAttribute("aria-checked"),
        selectedIds: () => Object.keys(latest.selection).toSorted(),
    };
}

afterEach(() => {
    cleanup();
});

describe("a Backlog section's select-all checkbox", () => {
    it.each<{ name: string; selected: Selection; state: string }>([
        { name: "no row is", selected: {}, state: "false" },
        { name: "one row is", selected: { t2: true }, state: "mixed" },
        {
            name: "every row is",
            selected: { t1: true, t2: true, t3: true },
            state: "true",
        },
        {
            name: "only a row of another section is",
            selected: { other: true },
            state: "false",
        },
    ])("is $state when $name selected", ({ selected, state }) => {
        const section = renderSection({ selected, tasks: makeTasks(3) });

        expect(section.selectAllState()).toBe(state);
    });

    it("selects every row and keeps the selected rows of other sections", () => {
        const section = renderSection({
            selected: { other: true, t2: true },
            tasks: makeTasks(3),
        });

        section.clickSelectAll();

        expect(section.selectedIds()).toEqual(["other", "t1", "t2", "t3"]);
        expect(section.rowStates()).toEqual([
            "selected",
            "selected",
            "selected",
        ]);
    });

    it("clears every row and keeps the selected rows of other sections", () => {
        const section = renderSection({
            selected: { other: true, t1: true, t2: true, t3: true },
            tasks: makeTasks(3),
        });

        section.clickSelectAll();

        expect(section.selectedIds()).toEqual(["other"]);
        expect(section.rowStates()).toEqual([undefined, undefined, undefined]);
    });
});

describe("a Backlog row's checkbox", () => {
    it("selects its row only", () => {
        const section = renderSection({ tasks: makeTasks(3) });

        section.clickRowCheckbox(1);

        expect(section.selectedIds()).toEqual(["t2"]);
        expect(section.rowStates()).toEqual([undefined, "selected", undefined]);
    });

    it("drops the row it clears from the selection", () => {
        const section = renderSection({
            selected: { t1: true, t2: true },
            tasks: makeTasks(3),
        });

        section.clickRowCheckbox(1);

        expect(section.selectedIds()).toEqual(["t1"]);
        expect(section.rowStates()).toEqual(["selected", undefined, undefined]);
    });

    it("is not shown to a person who can't manage the Sprint", () => {
        const section = renderSection({
            canManage: false,
            tasks: makeTasks(3),
        });

        expect(section.rowKeys()).toHaveLength(3);
        expect(section.checkboxes()).toHaveLength(0);
    });
});

describe("a Backlog section with more Tasks than a page", () => {
    it("shows the first 30, then 30 more, then all", () => {
        const tasks = makeTasks(65);
        const keys = tasks.map((task) => task.key);
        const section = renderSection({ tasks });
        expect(section.rowKeys()).toEqual(keys.slice(0, 30));

        section.clickButton("sprints.loadMore");
        expect(section.rowKeys()).toEqual(keys.slice(0, 60));

        section.clickButton("sprints.showAll");
        expect(section.rowKeys()).toEqual(keys);
    });

    it("select-all takes the rows shown, then offers the rest", () => {
        const section = renderSection({ tasks: makeTasks(65) });

        section.clickSelectAll();
        expect(section.selectedIds()).toHaveLength(30);
        expect(section.selectAllState()).toBe("true");

        section.clickButton("sprints.selectAllMatching");
        expect(section.selectedIds()).toHaveLength(65);
        expect(section.rowKeys()).toHaveLength(65);
        expect(section.selectAllState()).toBe("true");
    });

    it("turns select-all to partly selected when more rows are loaded", () => {
        const section = renderSection({ tasks: makeTasks(65) });

        section.clickSelectAll();
        section.clickButton("sprints.loadMore");

        expect(section.selectedIds()).toHaveLength(30);
        expect(section.selectAllState()).toBe("mixed");
    });
});
