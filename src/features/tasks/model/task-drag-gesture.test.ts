import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { BoardTasksCache, Task } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { TaskMoveUpdate } from "@/features/tasks/lib/reorder-tasks-in-memory";

import { taskKeys } from "@/entities/task";
import { moveTasksToColumnInMemory } from "@/features/tasks/lib/move-task-to-column-in-memory";

import type { TasksCacheRollback } from "./optimistic-tasks-edit";

import { startTaskDragGesture } from "./task-drag-gesture";

const projectId = "proj_1";
const boardId = "board_1";
const boardKey = taskKeys.board(projectId, boardId);
const columns: BoardColumn[] = [
    { id: "todo", isDone: false, name: "To do" },
    { id: "doing", isDone: false, name: "Doing" },
    { id: "done", isDone: true, name: "Done" },
];

function board(tasks: Task[]): BoardTasksCache {
    const taskPositions = new Map<string, number>();
    const perColumn = new Map<string, number>();
    for (const item of tasks) {
        const position = perColumn.get(item.status) ?? 0;
        taskPositions.set(item.id, position);
        perColumn.set(item.status, position + 1);
    }
    return { taskPositions, tasks };
}

function byId(updates: readonly TaskMoveUpdate[] | undefined) {
    return (updates ?? []).toSorted((left, right) =>
        left.id.localeCompare(right.id)
    );
}

function columnOrder(cache: BoardTasksCache, status: string) {
    return cache.tasks
        .filter((item) => item.status === status)
        .map((item) => item.id);
}

/** To do: a, b, e · Done: c */
function setup() {
    const queryClient = new QueryClient();
    queryClient.setQueryData<BoardTasksCache>(
        boardKey,
        board([task("a"), task("b"), task("e"), task("c", "done")])
    );
    const releaseHold = vi.fn();
    const gesture = startTaskDragGesture(queryClient, projectId, boardId, {
        holdRefresh: () => releaseHold,
    });
    const read = () => queryClient.getQueryData<BoardTasksCache>(boardKey)!;
    const taskById = (id: string) =>
        read().tasks.find((item) => item.id === id);
    /** One dragOver step: `ids` over `overId`, computed from the cache. */
    const dragOver = (ids: string[], overId: string) => {
        const step = moveTasksToColumnInMemory(
            read().tasks,
            columns,
            ids,
            overId
        );
        if (step) gesture.preview(step);
    };
    /** A colleague's change landing in the cache (a refetch, a settle). */
    const land = (id: string, patch: Partial<Task>) =>
        queryClient.setQueryData<BoardTasksCache>(boardKey, (current) => ({
            ...current!,
            tasks: current!.tasks.map((item) =>
                item.id === id ? { ...item, ...patch } : item
            ),
        }));
    const drop = () => {
        let saved:
            | undefined
            | { rollback: TasksCacheRollback; updates: TaskMoveUpdate[] };
        gesture.drop((move) => {
            expect(releaseHold).not.toHaveBeenCalled();
            saved = move;
        });
        return saved;
    };
    return {
        dragOver,
        drop,
        gesture,
        land,
        queryClient,
        read,
        releaseHold,
        taskById,
    };
}

function task(id: string, status = "todo"): Task {
    return {
        boardId,
        createdAt: "2026-01-01T00:00:00.000Z",
        id,
        key: id.toUpperCase(),
        status,
        title: `Title ${id}`,
        type: "task",
    };
}

describe("startTaskDragGesture", () => {
    it("saves the dragged Task's status and only the positions its move renumbered", () => {
        const kit = setup();

        kit.dragOver(["a"], "c");
        const saved = kit.drop();

        // A renumbered Task keeps whatever status it has by then (#424): its
        // status only says where the drag expects it.
        expect(byId(saved?.updates)).toEqual([
            { id: "a", position: 0, status: "done" },
            { id: "b", keepStatus: true, position: 0, status: "todo" },
            { id: "c", keepStatus: true, position: 1, status: "done" },
            { id: "e", keepStatus: true, position: 1, status: "todo" },
        ]);
        expect(kit.releaseHold).toHaveBeenCalledOnce();
    });

    it("does not save a colleague's status change that landed during the drag", () => {
        const kit = setup();

        kit.dragOver(["a"], "doing");
        kit.land("e", { status: "doing" });
        kit.dragOver(["a"], "c");
        const saved = kit.drop();

        expect(byId(saved?.updates)).toEqual([
            { id: "a", position: 0, status: "done" },
            { id: "b", keepStatus: true, position: 0, status: "todo" },
            { id: "c", keepStatus: true, position: 1, status: "done" },
        ]);
    });

    it("does not save a Task it moved when something changed it since", () => {
        const kit = setup();

        kit.dragOver(["a", "b"], "c");
        kit.land("b", { status: "doing" });
        const saved = kit.drop();

        expect(saved?.updates.map((update) => update.id)).not.toContain("b");
        expect(saved?.updates).toContainEqual({
            id: "a",
            position: 0,
            status: "done",
        });
    });

    it("saves nothing when no preview ran, and still ends the hold", () => {
        const kit = setup();
        const save = vi.fn();

        kit.gesture.drop(save);

        expect(save).not.toHaveBeenCalled();
        expect(kit.releaseHold).toHaveBeenCalledOnce();
    });

    it("keeps the drop shown over a Board fetch that started before the drag", async () => {
        const queryClient = new QueryClient();
        queryClient.setQueryData<BoardTasksCache>(
            boardKey,
            board([task("a"), task("c", "done")])
        );
        let answer!: (cache: BoardTasksCache) => void;
        void queryClient.fetchQuery({
            queryFn: () =>
                new Promise<BoardTasksCache>((resolve) => {
                    answer = resolve;
                }),
            queryKey: boardKey,
        });

        const gesture = startTaskDragGesture(queryClient, projectId, boardId, {
            holdRefresh: () => vi.fn(),
        });
        const step = moveTasksToColumnInMemory(
            queryClient.getQueryData<BoardTasksCache>(boardKey)!.tasks,
            columns,
            ["a"],
            "done"
        )!;
        gesture.preview(step);
        answer(board([task("a"), task("c", "done")]));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(
            queryClient
                .getQueryData<BoardTasksCache>(boardKey)!
                .tasks.find((item) => item.id === "a")?.status
        ).toBe("done");
    });

    describe("cancel", () => {
        it("puts the Board back exactly as it was when the drag started", () => {
            const kit = setup();
            const start = kit.read();

            kit.dragOver(["a"], "doing");
            kit.dragOver(["a"], "c");
            kit.gesture.cancel();

            expect(kit.read()).toEqual(start);
            expect(columnOrder(kit.read(), "todo")).toEqual(["a", "b", "e"]);
            expect(kit.releaseHold).toHaveBeenCalledOnce();
        });

        it("keeps a colleague's change that landed during the drag", () => {
            const kit = setup();

            kit.dragOver(["a"], "c");
            kit.land("e", { title: "Renamed by a colleague" });
            kit.gesture.cancel();

            expect(kit.taskById("e")?.title).toBe("Renamed by a colleague");
            expect(kit.taskById("a")?.status).toBe("todo");
            expect(kit.read().taskPositions.get("a")).toBe(0);
            expect(kit.read().taskPositions.get("c")).toBe(0);
        });

        it("keeps a change that landed between two previews", () => {
            const kit = setup();

            kit.dragOver(["a"], "doing");
            kit.land("e", { title: "Renamed by a colleague" });
            kit.dragOver(["a"], "c");
            kit.gesture.cancel();

            expect(kit.taskById("e")?.title).toBe("Renamed by a colleague");
            expect(kit.taskById("a")?.status).toBe("todo");
        });

        it("says whether there was a preview to take back", () => {
            const idle = setup();
            expect(idle.gesture.cancel()).toBe(false);

            const moved = setup();
            moved.dragOver(["a"], "c");
            expect(moved.gesture.cancel()).toBe(true);
        });
    });

    describe("a refused drop", () => {
        it("takes back only the drag, keeping a colleague's change that landed during it", () => {
            const kit = setup();

            kit.dragOver(["a"], "doing");
            kit.land("e", { status: "doing" });
            kit.dragOver(["a"], "c");
            const saved = kit.drop();
            saved?.rollback();

            expect(kit.taskById("a")?.status).toBe("todo");
            expect(kit.taskById("e")?.status).toBe("doing");
        });
    });
});
