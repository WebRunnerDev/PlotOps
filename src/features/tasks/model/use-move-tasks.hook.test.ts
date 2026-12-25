import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskKeys, taskMoveMutationKey } from "@/entities/task";
import {
    PARENT_GATE_ERROR,
    TASK_DONE_ERROR,
} from "@/features/tasks/lib/task-structure";

import {
    BOARD_ID,
    boardCacheOf,
    deferred,
    mountBoardTasks,
    OTHER_BOARD_ID,
    PROJECT_ID,
    provider,
    receive,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
    toastError,
} from "./board-tasks.test-helper";
import { activityKey } from "./use-task-activity";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

type Board = Awaited<ReturnType<typeof mountBoardTasks>>;

const threeTasks = () => [task("a"), task("b"), task("c", { status: "doing" })];

const withOpenSubtask = () => [task("a"), task("child", { parentId: "a" })];

const preview = { persist: false };

/** The Tasks saved into Done, in saving order. */
const savedIntoDone = () =>
    provider.persistTaskMoves.mock.calls.flatMap(([, updates]) =>
        updates
            .filter((update) => update.status === "done")
            .map((update) => update.id)
    );

describe("moveTasksToColumn", () => {
    it("shows the move at once and saves it", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        board.client.setQueryData(activityKey("a"), []);
        const answer = deferred<void>();
        provider.persistTaskMoves.mockReturnValue(answer.promise);
        act(() => board.api.moveTasksToColumn(["a"], "doing"));

        expect(board.cached("a")?.status).toBe("doing");
        await settle();
        expect(provider.persistTaskMoves).toHaveBeenCalledExactlyOnceWith(
            BOARD_ID,
            [
                { id: "c", position: 0, status: "doing" },
                { id: "a", position: 1, status: "doing" },
                { id: "b", position: 0, status: "todo" },
            ]
        );
        // The Realtime controller finds a move under way by this key.
        expect(
            board.client.isMutating({
                mutationKey: taskMoveMutationKey(PROJECT_ID),
            })
        ).toBe(1);

        answer.resolve();
        await settle();
        expect(
            board.client.getQueryState(activityKey("a"))?.isInvalidated
        ).toBe(true);
    });

    it("moves several Tasks in one write", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a", "b"], "doing"));
        await settle();

        expect(board.cached("a")?.status).toBe("doing");
        expect(board.cached("b")?.status).toBe("doing");
        expect(provider.persistTaskMoves).toHaveBeenCalledTimes(1);
    });

    it("saves nothing for a Task already in the column", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "todo"));
        await settle();

        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
    });

    it("with Realtime live, refetches once, after its echo had time to come", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing"));
        await settle();
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);

        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("in Guest Mode, refetches at once", async () => {
        const board = await mountBoardTasks({
            guest: true,
            tasks: threeTasks(),
        });
        act(() => board.api.moveTasksToColumn(["a"], "doing"));
        await settle();

        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["any reason", "refused", "Failed to move task"],
        [
            "open Subtasks",
            PARENT_GATE_ERROR.incomplete_subtasks,
            "subtasks.doneRefused",
        ],
        [
            "an open blocker",
            TASK_DONE_ERROR.open_blocker,
            "taskLinks.blockedDoneRefused",
        ],
        [
            "another Parent Task rule",
            PARENT_GATE_ERROR.active_subtasks,
            "subtasks.archiveRefused",
        ],
    ])(
        "goes back when the server refuses for %s, with its toast",
        async (_name, error, message) => {
            provider.persistTaskMoves.mockRejectedValue(new Error(error));
            const board = await mountBoardTasks({ tasks: threeTasks() });
            act(() => board.api.moveTasksToColumn(["a"], "doing"));
            await settle();

            expect(board.cached("a")?.status).toBe("todo");
            expect(toastError.mock.calls.map(([text]) => text)).toEqual([
                message,
            ]);
        }
    );

    it.each([
        [
            "an open Subtask",
            [task("a"), task("child", { parentId: "a" })],
            "subtasks.doneRefused",
        ],
        [
            "an open blocker",
            [task("a", { blockerIds: ["b"] }), task("b")],
            "taskLinks.blockedDoneRefused",
        ],
    ])(
        "keeps a Task with %s out of Done, with a toast and no request",
        async (_name, tasks, message) => {
            const board = await mountBoardTasks({ tasks });
            act(() => board.api.moveTasksToColumn(["a"], "done"));
            await settle();

            expect(board.cached("a")?.status).toBe("todo");
            expect(provider.persistTaskMoves).not.toHaveBeenCalled();
            expect(toastError.mock.calls.map(([text]) => text)).toEqual([
                message,
            ]);
        }
    );
});

describe("moving a selection into Done", () => {
    it.each([
        [
            "an open Subtask",
            [task("a"), task("b"), task("c"), task("child", { parentId: "b" })],
            "subtasks.doneRefused",
        ],
        [
            "an open blocker",
            [
                task("a"),
                task("b", { blockerIds: ["other"] }),
                task("c"),
                task("other"),
            ],
            "taskLinks.blockedDoneRefused",
        ],
        [
            "an open blocker the caches do not hold",
            [task("a"), task("b", { blockerIds: ["elsewhere"] }), task("c")],
            "taskLinks.blockedDoneRefused",
        ],
    ])(
        "leaves the Task with %s and moves the others",
        async (_name, tasks, message) => {
            const board = await mountBoardTasks({ tasks });
            act(() =>
                board.api.moveTasksToColumn(["a", "b", "c"], "done", preview)
            );
            act(() => board.api.commitTaskDragGesture());
            await settle();

            expect(board.cached("a")?.status).toBe("done");
            expect(board.cached("b")?.status).toBe("todo");
            expect(board.cached("c")?.status).toBe("done");
            expect(savedIntoDone()).toEqual(["a", "c"]);
            expect(toastError.mock.calls.map(([text]) => text)).toEqual([
                message,
            ]);
        }
    );

    it.each([
        [
            "a Parent Task with its last open Subtask",
            [task("a"), task("b", { parentId: "a" })],
        ],
        [
            "a blocked Task with its last open blocker",
            [task("a", { blockerIds: ["b"] }), task("b")],
        ],
    ])(
        "moves %s, saving the one the other waits for first",
        async (_name, tasks) => {
            const board = await mountBoardTasks({ tasks });
            act(() => board.api.moveTasksToColumn(["a", "b"], "done", preview));
            act(() => board.api.commitTaskDragGesture());
            await settle();

            expect(board.cached("a")?.status).toBe("done");
            expect(savedIntoDone()).toEqual(["b", "a"]);
            expect(toastError).not.toHaveBeenCalled();
        }
    );

    it.each([
        ["in a selection", ["a", "b"]],
        ["dragged alone", ["b"]],
    ])(
        "puts a refused Task %s back where the drag took it from, not in a column passed on the way",
        async (_name, dragged) => {
            const board = await mountBoardTasks({
                tasks: [
                    task("first"),
                    task("b", { blockerIds: ["other"] }),
                    task("last"),
                    task("a"),
                    task("other", { status: "doing" }),
                ],
            });
            act(() => board.api.moveTasksToColumn(dragged, "doing", preview));
            expect(board.cached("b")?.status).toBe("doing");
            act(() => board.api.moveTasksToColumn(dragged, "done", preview));
            act(() => board.api.commitTaskDragGesture());
            await settle();

            expect(board.cached("b")?.status).toBe("todo");
            expect(
                board
                    .shownIds()
                    .filter((id) => ["b", "first", "last"].includes(id))
            ).toEqual(["first", "b", "last"]);
            const saved = provider.persistTaskMoves.mock.calls.flatMap(
                ([, updates]) => updates.map((update) => update.id)
            );
            expect(saved).toEqual(dragged.filter((id) => id !== "b"));
        }
    );

    it("puts a refused Task back in its place after the drag passed its own column again", async () => {
        const board = await mountBoardTasks({
            tasks: [
                task("first"),
                task("b", { blockerIds: ["other"] }),
                task("last"),
                task("other", { status: "doing" }),
            ],
        });
        for (const columnId of ["doing", "todo", "done"]) {
            act(() => board.api.moveTasksToColumn(["b"], columnId, preview));
        }
        expect(toastError).toHaveBeenCalledTimes(1);
        act(() => board.api.commitTaskDragGesture());
        await settle();

        expect(board.shownIds()).toEqual(["first", "b", "last", "other"]);
        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
    });

    it("says why a Task stayed once, however many steps the drag takes", async () => {
        const board = await mountBoardTasks({
            tasks: [task("a"), task("b"), task("child", { parentId: "b" })],
        });
        act(() => board.api.moveTasksToColumn(["a", "b"], "done", preview));
        act(() => board.api.moveTasksToColumn(["a", "b"], "done", preview));

        expect(board.cached("a")?.status).toBe("done");
        expect(toastError).toHaveBeenCalledTimes(1);
    });
});

describe("reorderTaskWithin", () => {
    it("shows the new order and saves it", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.reorderTaskWithin("b", "a"));
        await settle();

        expect(board.shownIds()).toEqual(["b", "a", "c"]);
        expect(provider.persistTaskMoves).toHaveBeenCalledExactlyOnceWith(
            BOARD_ID,
            [
                { id: "b", position: 0, status: "todo" },
                { id: "a", position: 1, status: "todo" },
            ]
        );
    });

    it("reorders the Tasks shown, while hidden ones keep their slots", async () => {
        const board = await mountBoardTasks({
            tasks: [task("a"), task("hidden"), task("b")],
        });
        act(() =>
            board.api.reorderTaskWithin("b", "a", {
                visibleColumnTaskIds: ["a", "b"],
            })
        );
        await settle();

        expect(board.shownIds()).toEqual(["b", "hidden", "a"]);
    });

    it("saves nothing for a preview step", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.reorderTaskWithin("b", "a", preview));
        await settle();

        expect(board.shownIds()).toEqual(["b", "a", "c"]);
        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
    });
});

describe("a drag", () => {
    it("shows its steps and saves only what it moved, once, on the drop", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.beginTaskDragGesture());
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        await settle();
        expect(board.cached("a")?.status).toBe("doing");
        expect(provider.persistTaskMoves).not.toHaveBeenCalled();

        act(() => board.api.commitTaskDragGesture());
        await settle();
        expect(provider.persistTaskMoves).toHaveBeenCalledExactlyOnceWith(
            BOARD_ID,
            [
                { id: "b", keepStatus: true, position: 0, status: "todo" },
                { id: "a", position: 1, status: "doing" },
            ]
        );
    });

    it("ends with a persisted step, which is its drop", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        act(() => board.api.reorderTaskWithin("a", "c"));
        await settle();
        expect(provider.persistTaskMoves).toHaveBeenCalledTimes(1);

        act(() => board.api.commitTaskDragGesture());
        await settle();
        expect(provider.persistTaskMoves).toHaveBeenCalledTimes(1);
    });

    it("saves nothing when it moved nothing", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.beginTaskDragGesture());
        act(() => board.api.commitTaskDragGesture());
        await settle();

        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
    });

    it("goes back when the drop is refused", async () => {
        provider.persistTaskMoves.mockRejectedValue(new Error("refused"));
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        act(() => board.api.commitTaskDragGesture());
        await settle();

        expect(board.cached("a")?.status).toBe("todo");
        expect(toastError).toHaveBeenCalledExactlyOnceWith(
            "Failed to move task"
        );
    });

    it("is not overwritten by a Board fetch that started before it", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        const stale = deferred<ReturnType<typeof boardCacheOf>>();
        provider.fetchBoardTasks.mockReturnValue(stale.promise);
        act(() => void board.api.refetch());
        await settle();
        act(() => board.api.beginTaskDragGesture());
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        stale.resolve(boardCacheOf(threeTasks()));
        await settle();

        expect(board.cached("a")?.status).toBe("doing");
    });

    it("holds Realtime refreshes until it ends", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.beginTaskDragGesture());
        receive("tasks", { eventType: "DELETE" });
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);

        act(() => board.api.commitTaskDragGesture());
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("cancelled, goes back and fetches the Board again", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        act(() => board.api.rollbackTaskDragGesture());

        expect(board.cached("a")?.status).toBe("todo");
        await settle(REFRESH_MS);
        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("cancelled before it moved anything, fetches nothing", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.beginTaskDragGesture());
        act(() => board.api.rollbackTaskDragGesture());
        await settle(REFRESH_MS);

        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["leaving the page", (board: Board) => board.unmount()],
        [
            "switching the Board",
            (board: Board) => board.showBoard(OTHER_BOARD_ID),
        ],
    ])("is taken back by %s", async (_name, leave) => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        leave(board);
        await settle();

        expect(board.cached("a")?.status).toBe("todo");
        expect(provider.persistTaskMoves).not.toHaveBeenCalled();
    });

    // The drag goes back before the Realtime channel closes: the other way
    // round, its edit would mark the Board fresh again and the refresh that
    // waited for the drag would be lost.
    it("left with a refresh waiting, leaves the Board stale", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
        receive("tasks", { eventType: "DELETE" });
        board.unmount();
        await settle(REFRESH_MS);

        expect(board.cached("a")?.status).toBe("todo");
        expect(
            board.client.getQueryState(taskKeys.board(PROJECT_ID, BOARD_ID))
                ?.isInvalidated
        ).toBe(true);
    });

    it("holds refreshes no longer once the Board is switched", async () => {
        const board = await mountBoardTasks({ tasks: threeTasks() });
        act(() => board.api.beginTaskDragGesture());
        board.showBoard(OTHER_BOARD_ID);
        await settle();
        provider.fetchBoardTasks.mockClear();
        receive("tasks", { eventType: "DELETE" });
        await settle(REFRESH_MS);

        expect(provider.fetchBoardTasks).toHaveBeenCalledWith(OTHER_BOARD_ID);
    });

    describe("over a Done column the Task may not enter", () => {
        it("says so once, however many steps it takes", async () => {
            const board = await mountBoardTasks({ tasks: withOpenSubtask() });
            act(() => board.api.moveTasksToColumn(["a"], "done", preview));
            act(() => board.api.moveTasksToColumn(["a"], "done", preview));

            expect(board.cached("a")?.status).toBe("todo");
            expect(toastError).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["dropped", "commitTaskDragGesture"],
            ["cancelled", "rollbackTaskDragGesture"],
        ] as const)(
            "says so again in the drag after one %s",
            async (_name, end) => {
                const board = await mountBoardTasks({
                    tasks: withOpenSubtask(),
                });
                act(() => board.api.moveTasksToColumn(["a"], "done", preview));
                act(() => board.api[end]());
                act(() => board.api.moveTasksToColumn(["a"], "done", preview));

                expect(toastError).toHaveBeenCalledTimes(2);
            }
        );

        it("says so again after a step over a column it may enter", async () => {
            const board = await mountBoardTasks({ tasks: withOpenSubtask() });
            act(() => board.api.moveTasksToColumn(["a"], "done", preview));
            act(() => board.api.moveTasksToColumn(["a"], "doing", preview));
            act(() => board.api.moveTasksToColumn(["a"], "done", preview));

            expect(toastError).toHaveBeenCalledTimes(2);
        });
    });
});
