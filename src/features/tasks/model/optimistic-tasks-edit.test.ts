import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { BoardTasksCache, Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";

import {
    editTasksOptimistically,
    holdOptimisticEdit,
} from "./optimistic-tasks-edit";

const projectId = "proj_1";
const boardId = "board_1";
const boardKey = taskKeys.board(projectId, boardId);

function setup(tasks: Task[] = [task("a"), task("b")]) {
    const queryClient = new QueryClient();
    queryClient.setQueryData<BoardTasksCache>(boardKey, {
        taskPositions: new Map(tasks.map((item, index) => [item.id, index])),
        tasks,
    });
    const read = () => queryClient.getQueryData<BoardTasksCache>(boardKey)!;
    const taskById = (id: string) =>
        read().tasks.find((item) => item.id === id);
    const edit = (id: string, patch: Partial<Task>) =>
        editTasksOptimistically(queryClient, projectId, boardId, (current) => ({
            ...current,
            tasks: current.tasks.map((item) =>
                item.id === id ? { ...item, ...patch } : item
            ),
        }));
    return { edit, queryClient, read, taskById };
}

function task(id: string, overrides: Partial<Task> = {}): Task {
    return {
        boardId,
        createdAt: "2026-01-01T00:00:00.000Z",
        id,
        key: id.toUpperCase(),
        status: "todo",
        title: `Title ${id}`,
        type: "task",
        ...overrides,
    };
}

describe("editTasksOptimistically", () => {
    it("shows the edit at once", () => {
        const { edit, taskById } = setup();

        edit("a", { title: "Renamed" });

        expect(taskById("a")?.title).toBe("Renamed");
    });

    it("rolling back a failed edit keeps another Task's edit still in flight", () => {
        const { edit, taskById } = setup();

        const failed = edit("a", { title: "Renamed" });
        edit("b", { status: "done" });
        failed();

        expect(taskById("a")?.title).toBe("Title a");
        expect(taskById("b")?.status).toBe("done");
    });

    it("rolling back keeps a later edit of another field of the same Task", () => {
        const { edit, taskById } = setup();

        const failed = edit("a", { title: "Renamed" });
        edit("a", { priority: "high" });
        failed();

        expect(taskById("a")?.title).toBe("Title a");
        expect(taskById("a")?.priority).toBe("high");
    });

    it("rolling back keeps a value that changed again after the edit", () => {
        const { edit, taskById } = setup();

        const failed = edit("a", { title: "Renamed" });
        edit("a", { title: "Renamed twice" });
        failed();

        expect(taskById("a")?.title).toBe("Renamed twice");
    });

    it("rolling back clears a field the edit set", () => {
        const { edit, taskById } = setup();

        const failed = edit("a", { priority: "high" });
        failed();

        expect(taskById("a")).not.toHaveProperty("priority");
    });

    it("rolling back puts a moved Task back in its place", () => {
        const { queryClient, read } = setup();

        const failed = editTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            (current) => ({
                taskPositions: new Map([...current.taskPositions, ["a", 5]]),
                tasks: current.tasks.map((item) =>
                    item.id === "a" ? { ...item, status: "done" } : item
                ),
            })
        );
        failed();

        expect(read().taskPositions.get("a")).toBe(0);
        expect(read().tasks.find((item) => item.id === "a")?.status).toBe(
            "todo"
        );
    });

    it("rolling back a dropped drag returns the Task to where the drag started", () => {
        const { edit, queryClient, read, taskById } = setup();
        const dragStart = read();
        edit("a", { status: "in_progress" }); // the preview while dragging

        const failed = editTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            (current) => ({
                ...current,
                tasks: current.tasks.map((item) =>
                    item.id === "a" ? { ...item, status: "done" } : item
                ),
            }),
            { since: dragStart }
        );
        failed();

        expect(taskById("a")?.status).toBe("todo");
    });

    it("rolling back a drag committed as previewed returns the Task to where the drag started", () => {
        const { edit, queryClient, read, taskById } = setup();
        const dragStart = read();
        edit("a", { status: "in_progress" }); // previews while dragging
        edit("a", { status: "done" });

        const failed = holdOptimisticEdit(
            queryClient,
            projectId,
            boardId,
            dragStart
        );
        expect(taskById("a")?.status).toBe("done");
        failed();

        expect(taskById("a")?.status).toBe("todo");
    });

    it("a Board fetch already in flight cannot overwrite the edit", async () => {
        const { edit, queryClient, taskById } = setup();
        const staleAnswer: { send?: (cache: BoardTasksCache) => void } = {};
        const staleFetch = queryClient
            .fetchQuery({
                queryFn: () =>
                    new Promise<BoardTasksCache>((resolve) => {
                        staleAnswer.send = resolve;
                    }),
                queryKey: boardKey,
            })
            .catch(() => {});

        edit("a", { title: "Renamed" });
        staleAnswer.send?.({
            taskPositions: new Map([
                ["a", 0],
                ["b", 1],
            ]),
            tasks: [task("a"), task("b")],
        });
        await staleFetch;

        expect(taskById("a")?.title).toBe("Renamed");
    });

    it("does nothing before the Board's Tasks are loaded", () => {
        const queryClient = new QueryClient();

        const rollback = editTasksOptimistically(
            queryClient,
            projectId,
            boardId,
            () => ({ taskPositions: new Map(), tasks: [task("a")] })
        );
        rollback();

        expect(queryClient.getQueryData(boardKey)).toBeUndefined();
    });
});
