import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";
import type { BulkOutcome } from "@/features/tasks/lib/run-each-settled";

import { taskKeys } from "@/entities/task";
import { PARENT_GATE_ERROR } from "@/features/tasks/lib/task-structure";

import {
    BOARD_ID,
    deferred,
    mountBoardTasks,
    PROJECT_ID,
    provider,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

type Board = Awaited<ReturnType<typeof mountBoardTasks>>;

const archivedKey = taskKeys.archived(PROJECT_ID, BOARD_ID);
const archived = (id: string) =>
    task(id, { archivedAt: "2026-12-02T00:00:00.000Z" });
const archiveIds = (board: Board) =>
    board.client.getQueryData<Task[]>(archivedKey)?.map((item) => item.id);
const deletedIds = () =>
    provider.deleteTaskRecord.mock.calls.map(([taskId]) => taskId);
/** From here on only the hooks' own edits show: no refetch answers. */
const stopRefetches = () =>
    provider.fetchBoardTasks.mockReturnValue(deferred<never>().promise);

const runDeleteTasks = async (board: Board, taskIds: string[]) => {
    let outcome: BulkOutcome | undefined;
    await act(async () => {
        outcome = await board.api.deleteTasks(taskIds);
    });
    return outcome;
};

describe("deleteTask", () => {
    it("hides the Task from the Board at once, then refreshes", async () => {
        const answer = deferred<void>();
        provider.deleteTaskRecord.mockReturnValue(answer.promise);
        const board = await mountBoardTasks({ tasks: [task("a"), task("b")] });
        act(() => void board.api.deleteTask("a"));
        expect(board.cached("a")).toBeUndefined();
        await settle();
        expect(deletedIds()).toEqual(["a"]);

        answer.resolve();
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("hides an archived Task from the archive, over a fetch under way", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(archivedKey, [archived("a"), archived("b")]);
        const stale = deferred<Task[]>();
        void board.client
            .fetchQuery({
                queryFn: () => stale.promise,
                queryKey: archivedKey,
                staleTime: 0,
            })
            .catch(() => {});
        await settle();
        provider.deleteTaskRecord.mockReturnValue(deferred<void>().promise);
        act(() => void board.api.deleteTask("a"));
        stale.resolve([archived("a"), archived("b")]);
        await settle();

        expect(archiveIds(board)).toEqual(["b"]);
    });

    it("keeps the Task in the archive until the server deletes it, with hideFirst off", async () => {
        const answer = deferred<void>();
        provider.deleteTaskRecord.mockReturnValue(answer.promise);
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(archivedKey, [archived("a"), archived("b")]);
        act(() => void board.api.deleteTask("a", { hideFirst: false }));
        await settle();
        expect(deletedIds()).toEqual(["a"]);
        expect(archiveIds(board)).toEqual(["a", "b"]);

        answer.resolve();
        await settle();
        expect(archiveIds(board)).toEqual(["b"]);
    });

    it("refuses a Parent Task with Subtasks before any request", async () => {
        const board = await mountBoardTasks({
            tasks: [task("parent"), task("child", { parentId: "parent" })],
        });
        await act(() =>
            expect(board.api.deleteTask("parent")).rejects.toThrow(
                PARENT_GATE_ERROR.subtasks_exist
            )
        );

        expect(deletedIds()).toEqual([]);
        expect(board.shownIds()).toEqual(["parent", "child"]);
    });

    it("brings the Task back and refreshes the archive when refused", async () => {
        const refusal = new Error("refused");
        provider.deleteTaskRecord.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [task("a"), task("b")] });
        board.client.setQueryData(archivedKey, []);
        stopRefetches();
        await act(() =>
            expect(board.api.deleteTask("a")).rejects.toBe(refusal)
        );

        expect(board.shownIds()).toEqual(["a", "b"]);
        expect(board.client.getQueryState(archivedKey)?.isInvalidated).toBe(
            true
        );
    });
});

describe("deleteTasks", () => {
    it("asks for nothing without Tasks", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });

        expect(await runDeleteTasks(board, [""])).toEqual({
            done: [],
            errors: new Map(),
            failed: [],
        });
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);
    });

    it("deletes Subtasks before their Parent Task", async () => {
        const board = await mountBoardTasks({
            tasks: [task("parent"), task("child", { parentId: "parent" })],
        });
        const outcome = await runDeleteTasks(board, [
            "parent",
            "child",
            "parent",
        ]);

        expect(deletedIds()).toEqual(["child", "parent"]);
        expect(outcome).toMatchObject({
            done: ["child", "parent"],
            failed: [],
        });
    });

    it("hides every Task up front and refreshes once, after the run", async () => {
        const answers = [deferred<void>(), deferred<void>()];
        for (const answer of answers) {
            provider.deleteTaskRecord.mockReturnValueOnce(answer.promise);
        }
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(archivedKey, [archived("a"), archived("b")]);
        act(() => void board.api.deleteTasks(["a", "b"]));
        expect(archiveIds(board)).toEqual([]);

        answers[0]!.resolve();
        await settle(REFRESH_MS);
        expect(deletedIds()).toEqual(["a", "b"]);
        expect(board.client.getQueryState(archivedKey)?.isInvalidated).toBe(
            false
        );
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);

        answers[1]!.resolve();
        await settle(REFRESH_MS);
        expect(board.client.getQueryState(archivedKey)?.isInvalidated).toBe(
            true
        );
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("goes on past a Task that fails, which comes back", async () => {
        const refusal = new Error("refused");
        provider.deleteTaskRecord.mockRejectedValueOnce(refusal);
        const board = await mountBoardTasks({ tasks: [task("a"), task("b")] });
        stopRefetches();
        const outcome = await runDeleteTasks(board, ["a", "b"]);

        expect(outcome).toEqual({
            done: ["b"],
            errors: new Map([["a", refusal]]),
            failed: ["a"],
        });
        expect(board.shownIds()).toEqual(["a"]);
    });

    it("neither tries nor hides a Parent Task whose Subtask is not selected", async () => {
        const board = await mountBoardTasks({
            tasks: [
                task("parent"),
                task("child", { parentId: "parent" }),
                task("other"),
            ],
        });
        const answer = deferred<void>();
        provider.deleteTaskRecord.mockReturnValue(answer.promise);
        let outcome: BulkOutcome | undefined;
        act(() => {
            void board.api.deleteTasks(["parent", "other"]).then((value) => {
                outcome = value;
            });
        });
        expect(board.cached("parent")).toBeDefined();
        answer.resolve();
        await settle();

        expect(deletedIds()).toEqual(["other"]);
        expect(outcome).toMatchObject({ done: ["other"], failed: ["parent"] });
        expect(outcome?.errors.get("parent")).toHaveProperty(
            "message",
            PARENT_GATE_ERROR.subtasks_exist
        );
    });

    it("brings back a Parent Task not tried because its Subtask failed", async () => {
        provider.deleteTaskRecord.mockRejectedValue(new Error("refused"));
        const board = await mountBoardTasks({
            tasks: [task("parent"), task("child", { parentId: "parent" })],
        });
        stopRefetches();
        const outcome = await runDeleteTasks(board, ["parent", "child"]);

        expect(deletedIds()).toEqual(["child"]);
        expect(outcome?.failed).toEqual(["child", "parent"]);
        expect(board.shownIds()).toEqual(["parent", "child"]);
    });
});
