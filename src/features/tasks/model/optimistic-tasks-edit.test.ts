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
    const remove = (...ids: string[]) =>
        editTasksOptimistically(queryClient, projectId, boardId, (current) => ({
            taskPositions: new Map(
                [...current.taskPositions].filter(([id]) => !ids.includes(id))
            ),
            tasks: current.tasks.filter((item) => !ids.includes(item.id)),
        }));
    return { edit, queryClient, read, remove, taskById };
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

/** Priority low → high (first edit) → urgent (second), both in flight. */
function twoEdits() {
    const kit = setup([task("a", { priority: "low" })]);
    const first = kit.edit("a", { priority: "high" });
    const second = kit.edit("a", { priority: "urgent" });
    return { ...kit, first, second };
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

    describe("two edits of one field in flight (low → high → urgent)", () => {
        it("both fail, the first one first: the server's value comes back", () => {
            const { first, second, taskById } = twoEdits();

            first();
            expect(taskById("a")?.priority).toBe("urgent");
            second();

            expect(taskById("a")?.priority).toBe("low");
        });

        it("both fail, the second one first: the server's value comes back", () => {
            const { first, second, taskById } = twoEdits();

            second();
            first();

            expect(taskById("a")?.priority).toBe("low");
        });

        it("the first goes through, the second fails: the first one's value stays", () => {
            const { first, second, taskById } = twoEdits();

            first.settle();
            second();

            expect(taskById("a")?.priority).toBe("high");
        });

        it("a refetch between them stays when both fail", () => {
            const { edit, queryClient, read, taskById } = setup([
                task("a", { priority: "low" }),
            ]);
            const first = edit("a", { priority: "high" });
            queryClient.setQueryData<BoardTasksCache>(boardKey, {
                ...read(),
                tasks: [task("a", { priority: "medium" })],
            });
            const second = edit("a", { priority: "urgent" });

            first();
            second();

            expect(taskById("a")?.priority).toBe("medium");
        });

        it("a failed move hands its starting place down to the next move", () => {
            const { queryClient, read } = setup([task("a"), task("b")]);
            const moveTo = (position: number) =>
                editTasksOptimistically(
                    queryClient,
                    projectId,
                    boardId,
                    (current) => ({
                        ...current,
                        taskPositions: new Map([
                            ...current.taskPositions,
                            ["a", position],
                        ]),
                    })
                );
            const first = moveTo(5);
            const second = moveTo(9);

            first();
            second();

            expect(read().taskPositions.get("a")).toBe(0);
        });
    });

    describe("three edits of one field in flight, all fail in any order", () => {
        const orders = [
            [0, 1, 2],
            [0, 2, 1],
            [1, 0, 2],
            [1, 2, 0],
            [2, 0, 1],
            [2, 1, 0],
        ];

        it.each(orders)(
            "low → medium → high → urgent, failing %i, %i, %i: the server's value comes back",
            (...order) => {
                const { edit, taskById } = setup([
                    task("a", { priority: "low" }),
                ]);
                const edits = [
                    edit("a", { priority: "medium" }),
                    edit("a", { priority: "high" }),
                    edit("a", { priority: "urgent" }),
                ];

                for (const index of order) edits[index]!();

                expect(taskById("a")?.priority).toBe("low");
            }
        );

        it.each(orders)(
            "moves 0 → 5 → 9 → 12, failing %i, %i, %i: the Task goes back to where it started",
            (...order) => {
                const { queryClient, read } = setup([task("a"), task("b")]);
                const moveTo = (position: number) =>
                    editTasksOptimistically(
                        queryClient,
                        projectId,
                        boardId,
                        (current) => ({
                            ...current,
                            taskPositions: new Map([
                                ...current.taskPositions,
                                ["a", position],
                            ]),
                        })
                    );
                const moves = [moveTo(5), moveTo(9), moveTo(12)];

                for (const index of order) moves[index]!();

                expect(read().taskPositions.get("a")).toBe(0);
            }
        );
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

    it("rolling back a removal (archive, delete) puts the Tasks back in their places", () => {
        const { read, remove } = setup([task("a"), task("b"), task("c")]);

        const failed = remove("a", "c");
        expect(read().tasks.map((item) => item.id)).toEqual(["b"]);
        failed();

        expect(read().tasks.map((item) => item.id)).toEqual(["a", "b", "c"]);
        expect(read().taskPositions.get("a")).toBe(0);
        expect(read().taskPositions.get("c")).toBe(2);
    });

    it("rolling back a removal keeps another edit still in flight", () => {
        const { edit, read, remove, taskById } = setup();

        const failed = remove("a");
        edit("b", { title: "Renamed" });
        failed();

        expect(read().tasks.map((item) => item.id)).toEqual(["a", "b"]);
        expect(taskById("b")?.title).toBe("Renamed");
    });

    it("rolling back one removal leaves another removal in place", () => {
        const { read, remove } = setup([task("a"), task("b"), task("c")]);

        remove("a");
        const failed = remove("b");
        failed();

        expect(read().tasks.map((item) => item.id)).toEqual(["b", "c"]);
        expect(read().taskPositions.has("a")).toBe(false);
        expect(read().taskPositions.get("b")).toBe(1);
    });

    it("rolling back a removal keeps a Task a refetch already put back", () => {
        const { queryClient, read, remove, taskById } = setup();

        const failed = remove("a");
        queryClient.setQueryData<BoardTasksCache>(boardKey, {
            taskPositions: new Map([
                ["a", 1],
                ["b", 0],
            ]),
            tasks: [task("b"), task("a", { title: "Fresh" })],
        });
        failed();

        expect(read().tasks.map((item) => item.id)).toEqual(["b", "a"]);
        expect(taskById("a")?.title).toBe("Fresh");
        expect(read().taskPositions.get("a")).toBe(1);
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
