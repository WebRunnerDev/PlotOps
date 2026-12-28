import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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

const archivedKey = taskKeys.archived(PROJECT_ID, BOARD_ID);
const parentAndChild = () => [
    task("parent"),
    task("child", { parentId: "parent" }),
    task("other"),
];

describe("archiveTasks", () => {
    it("hides the Tasks at once and archives them in one request", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });
        const answer = deferred<{ archivedCount: number }>();
        provider.archiveTaskRecords.mockReturnValue(answer.promise);
        let outcome: undefined | { archivedCount: number };
        act(() => {
            void board.api
                .archiveTasks(["parent", "child", "child", ""])
                .then((value) => {
                    outcome = value;
                });
        });

        expect(board.cached("parent")).toBeUndefined();
        expect(board.cached("child")).toBeUndefined();
        await settle();
        expect(provider.archiveTaskRecords).toHaveBeenCalledExactlyOnceWith([
            "parent",
            "child",
        ]);

        answer.resolve({ archivedCount: 2 });
        await settle();
        expect(outcome).toMatchObject({ archivedCount: 2 });
    });

    it("refreshes the Board, the archive and each Task's Activity", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });
        const keys = [
            archivedKey,
            taskKeys.activity("child"),
            taskKeys.activity("other"),
        ];
        for (const key of keys) board.client.setQueryData(key, []);
        await act(() => board.api.archiveTasks(["child", "other"]));

        expect(
            keys.map((key) => board.client.getQueryState(key)?.isInvalidated)
        ).toEqual([true, true, true]);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("asks for nothing without Tasks", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });

        await expect(board.api.archiveTasks([""])).resolves.toEqual({
            archivedCount: 0,
        });
        expect(provider.archiveTaskRecords).not.toHaveBeenCalled();
    });

    it("refuses a Parent Task whose active Subtask is not archived with it", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });

        await act(() =>
            expect(board.api.archiveTasks(["other", "parent"])).rejects.toThrow(
                PARENT_GATE_ERROR.active_subtasks
            )
        );
        expect(provider.archiveTaskRecords).not.toHaveBeenCalled();
        expect(board.shownIds()).toEqual(["parent", "child", "other"]);
    });

    it("brings the Tasks back to their places when refused", async () => {
        const refusal = new Error("refused");
        provider.archiveTaskRecords.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: parentAndChild() });
        // Only the rollback can bring it back: the refetch never answers.
        provider.fetchBoardTasks.mockReturnValue(deferred<never>().promise);
        await act(() =>
            expect(board.api.archiveTasks(["child"])).rejects.toBe(refusal)
        );

        expect(board.shownIds()).toEqual(["parent", "child", "other"]);
    });
});

describe("archiveTask", () => {
    it("archives one Task the same way", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });
        await act(() => board.api.archiveTask("other"));

        expect(provider.archiveTaskRecords).toHaveBeenCalledExactlyOnceWith([
            "other",
        ]);
    });

    it("refuses a Parent Task with an active Subtask", async () => {
        const board = await mountBoardTasks({ tasks: parentAndChild() });

        await act(() =>
            expect(board.api.archiveTask("parent")).rejects.toThrow(
                PARENT_GATE_ERROR.active_subtasks
            )
        );
        expect(provider.archiveTaskRecords).not.toHaveBeenCalled();
    });
});

describe("restoreTask", () => {
    it("restores onto this Board, then refreshes it, the archive and Activity", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        const keys = [archivedKey, taskKeys.activity("a")];
        for (const key of keys) board.client.setQueryData(key, []);
        await act(() => board.api.restoreTask("a"));

        expect(provider.restoreTaskRecord).toHaveBeenCalledExactlyOnceWith(
            "a",
            BOARD_ID
        );
        expect(
            keys.map((key) => board.client.getQueryState(key)?.isInvalidated)
        ).toEqual([true, true]);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("rejects when refused, and refreshes too", async () => {
        const refusal = new Error("refused");
        provider.restoreTaskRecord.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(archivedKey, [task("a")]);
        await act(() =>
            expect(board.api.restoreTask("a")).rejects.toBe(refusal)
        );

        expect(board.client.getQueryState(archivedKey)?.isInvalidated).toBe(
            true
        );
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });
});

describe("restoreTasks", () => {
    it("goes on past a Task that fails and reports both", async () => {
        const refusal = new Error("refused");
        provider.restoreTaskRecord.mockRejectedValueOnce(refusal);
        const board = await mountBoardTasks({ tasks: [] });
        let outcome: unknown;
        await act(async () => {
            outcome = await board.api.restoreTasks(["a", "b", "b", ""]);
        });

        expect(
            provider.restoreTaskRecord.mock.calls.map(([taskId]) => taskId)
        ).toEqual(["a", "b"]);
        expect(outcome).toEqual({
            done: ["b"],
            errors: new Map([["a", refusal]]),
            failed: ["a"],
        });
    });
});
