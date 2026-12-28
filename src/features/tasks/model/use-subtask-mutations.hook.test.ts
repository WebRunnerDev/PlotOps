import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskKeys } from "@/entities/task";

import {
    deferred,
    mountBoardTasks,
    OTHER_BOARD_ID,
    provider,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

/** Run `action`; of these Tasks, whose Activity did it mark stale? */
const staleActivityAfter = async (
    board: Awaited<ReturnType<typeof mountBoardTasks>>,
    taskIds: string[],
    action: () => Promise<unknown>
) => {
    for (const taskId of taskIds) {
        board.client.setQueryData(taskKeys.activity(taskId), []);
    }
    await act(action);
    return taskIds.filter(
        (taskId) =>
            board.client.getQueryState(taskKeys.activity(taskId))?.isInvalidated
    );
};

const expectOneRefresh = async () => {
    await settle(REFRESH_MS);
    expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
};

describe("createSubtask", () => {
    it("shows the Subtask on this Board and refreshes it, with both Activities", async () => {
        provider.createSubtaskRecord.mockResolvedValue(
            task("new", { parentId: "parent" })
        );
        const board = await mountBoardTasks({ tasks: [task("parent")] });
        const stale = await staleActivityAfter(
            board,
            ["parent", "new", "other"],
            () =>
                board.api.createSubtask("parent", "New", {
                    sprintId: "sprint",
                    taskType: "bug",
                })
        );

        expect(provider.createSubtaskRecord).toHaveBeenCalledExactlyOnceWith(
            "parent",
            "New",
            "bug",
            "sprint"
        );
        expect(board.shownIds()).toEqual(["parent", "new"]);
        expect(stale).toEqual(["parent", "new"]);
        await expectOneRefresh();
    });

    it("does not show a Subtask of another Board here", async () => {
        provider.createSubtaskRecord.mockResolvedValue(
            task("new", { boardId: OTHER_BOARD_ID, parentId: "parent" })
        );
        const board = await mountBoardTasks({ tasks: [task("a")] });
        await act(() => board.api.createSubtask("parent", "New"));

        expect(board.shownIds()).toEqual(["a"]);
    });

    it("rejects and shows nothing new when refused", async () => {
        const refusal = new Error("refused");
        provider.createSubtaskRecord.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [task("parent")] });

        await act(() =>
            expect(board.api.createSubtask("parent", "New")).rejects.toBe(
                refusal
            )
        );
        expect(board.shownIds()).toEqual(["parent"]);
    });
});

describe("setTaskParent", () => {
    it("saves the Parent Task and refreshes the Board, with both Activities", async () => {
        const board = await mountBoardTasks({
            tasks: [task("child"), task("parent")],
        });
        const stale = await staleActivityAfter(
            board,
            ["child", "parent", "other"],
            () => board.api.setTaskParent("child", "parent")
        );

        expect(provider.setTaskParent).toHaveBeenCalledExactlyOnceWith(
            "child",
            "parent"
        );
        expect(stale).toEqual(["child", "parent"]);
        await expectOneRefresh();
    });
});

describe("clearTaskParent", () => {
    it("shows the Task without a Parent Task and refreshes the Board, with both Activities", async () => {
        const board = await mountBoardTasks({
            tasks: [
                task("parent"),
                task("child", { parentId: "parent", parentKey: "TASK-parent" }),
            ],
        });
        // Only the hook's own edit shows: the refetch never answers.
        provider.fetchBoardTasks.mockReturnValue(deferred<never>().promise);
        const stale = await staleActivityAfter(
            board,
            ["child", "parent", "other"],
            () => board.api.clearTaskParent("child")
        );

        expect(provider.clearTaskParent).toHaveBeenCalledExactlyOnceWith(
            "child"
        );
        expect(board.cached("child")).toMatchObject({
            parentId: undefined,
            parentKey: undefined,
        });
        expect(stale).toEqual(["child", "parent"]);
        await expectOneRefresh();
    });
});
