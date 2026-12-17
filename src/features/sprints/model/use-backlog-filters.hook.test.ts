import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";

import { useBacklogFilters } from "@/features/sprints/model/use-backlog-filters";
import {
    useBoardCompletedVisibilityStore,
    useBoardSortStore,
} from "@/features/tasks";

const columns = [
    { id: "todo", isDone: false },
    { id: "done", isDone: true },
] as BoardColumn[];

const tasks = [
    task({ epicId: "epic", id: "login", sprintPosition: 2, title: "Login" }),
    task({ id: "logout", sprintPosition: 1, title: "Logout" }),
    task({ estimate: 3, id: "sized", sprintPosition: 3, title: "Sized" }),
    task({ id: "planned", sprintId: "sprint", title: "Planned" }),
    task({ id: "finished", status: "done", title: "Finished" }),
];

function ids(list: Task[]) {
    return list.map((item) => item.id).toSorted();
}

function setup() {
    return renderHook(
        ({ boardId }) => useBacklogFilters({ boardId, columns, tasks }),
        { initialProps: { boardId: "one" } }
    );
}

function task(fields: Partial<Task>): Task {
    return {
        labels: [],
        position: 0,
        priority: "medium",
        status: "todo",
        type: "task",
        ...fields,
    } as Task;
}

describe("useBacklogFilters", () => {
    afterEach(() => {
        useBoardCompletedVisibilityStore.setState({
            hideCompletedByBoardId: {},
        });
        useBoardSortStore.setState({ byBoardId: {} });
    });

    it("leaves every Task when nothing is chosen", () => {
        const { result } = setup();

        expect(ids(result.current.visibleTasks)).toEqual(ids(tasks));
        expect(result.current.filtersActive).toBe(false);
    });

    it("lists as the Backlog only Tasks outside a Sprint", () => {
        const { result } = setup();

        expect(ids(result.current.backlogTasks)).toEqual([
            "finished",
            "login",
            "logout",
            "sized",
        ]);
    });

    it("finds Tasks by the search text", () => {
        const { result } = setup();
        act(() => result.current.setSearchQuery("log"));

        expect(ids(result.current.visibleTasks)).toEqual(["login", "logout"]);
        expect(result.current.filtersActive).toBe(true);
    });

    it("leaves only Tasks without an estimate", () => {
        const { result } = setup();
        act(() => result.current.setOnlyUnestimated(true));

        expect(ids(result.current.visibleTasks)).not.toContain("sized");
        expect(result.current.visibleTasks).toHaveLength(tasks.length - 1);
        expect(result.current.filtersActive).toBe(true);
    });

    it("hides Tasks in a Done column when the Board hides completed ones", () => {
        useBoardCompletedVisibilityStore.setState({
            hideCompletedByBoardId: { one: true },
        });
        const { result } = setup();

        expect(ids(result.current.visibleTasks)).not.toContain("finished");
        expect(result.current.visibleTasks).toHaveLength(tasks.length - 1);
        expect(result.current.filtersActive).toBe(true);
    });

    it("turns an Epic's filter on and off", () => {
        const { result } = setup();

        act(() => result.current.handleToggleEpicFilter("epic"));
        expect(ids(result.current.visibleTasks)).toEqual(["login"]);

        act(() => result.current.handleToggleEpicFilter("epic"));
        expect(ids(result.current.visibleTasks)).toEqual(ids(tasks));
    });

    it("clears the Epic filter and keeps the search text", () => {
        const { result } = setup();
        act(() => {
            result.current.setSearchQuery("log");
            result.current.handleToggleEpicFilter("epic");
        });
        act(() => result.current.handleClearEpicFilter());

        expect(ids(result.current.visibleTasks)).toEqual(["login", "logout"]);
    });

    it("clears the search text, the filters and the estimate switch at once", () => {
        const { result } = setup();
        chooseAll(result);
        act(() => result.current.clearFilters());

        expect(result.current).toMatchObject(nothingChosen);
    });

    it("drops the choices when the Board changes", () => {
        const { rerender, result } = setup();
        chooseAll(result);
        rerender({ boardId: "two" });

        expect(result.current).toMatchObject(nothingChosen);
    });

    it("keeps the choices when the same Board renders again", () => {
        const { rerender, result } = setup();
        chooseAll(result);
        rerender({ boardId: "one" });

        expect(result.current).toMatchObject({
            filters: { epicIds: ["epic"] },
            onlyUnestimated: true,
            searchQuery: "log",
        });
    });

    it("gives the lists another reset key when a filter changes", () => {
        const { result } = setup();
        const before = result.current.listWindowResetKey;
        act(() => result.current.setSearchQuery("log"));

        expect(result.current.listWindowResetKey).not.toBe(before);
    });
});

const nothingChosen = {
    filters: { epicIds: [] },
    filtersActive: false,
    onlyUnestimated: false,
    searchQuery: "",
};

function chooseAll(result: ReturnType<typeof setup>["result"]) {
    act(() => {
        result.current.setSearchQuery("log");
        result.current.handleToggleEpicFilter("epic");
        result.current.setOnlyUnestimated(true);
    });
    expect(result.current.filtersActive).toBe(true);
}
