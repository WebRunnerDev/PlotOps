import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BoardColumn } from "@/features/boards";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";
import { TASK_DONE_ERROR } from "@/features/tasks/lib/task-structure";

import {
    BOARD_ID,
    deferred,
    fetchBoardColumns,
    mountBoardTasks,
    OTHER_BOARD_ID,
    PROJECT_ID,
    provider,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";
import { activityKey } from "./use-task-activity";

const targetColumns: BoardColumn[] = [
    { id: "backlog-2", isDone: false, name: "Backlog" },
    { id: "doing-2", isDone: false, name: " doing " },
    { id: "done-2", isDone: true, name: "Done" },
];
const targetColumnsKey = boardKeys.columns(PROJECT_ID, OTHER_BOARD_ID);

beforeEach(async () => {
    await setUpBoardTasksTest();
    fetchBoardColumns.mockResolvedValue(targetColumns);
});
afterEach(tearDownBoardTasksTest);

describe("moveTaskToOtherBoard", () => {
    it("moves the Task with its Subtasks, each to the column of the same name or the first", async () => {
        const board = await mountBoardTasks({
            tasks: [
                task("a"),
                task("same", { parentId: "a", status: "doing" }),
                task("none", { parentId: "a", status: "todo" }),
                task("stays"),
            ],
        });
        // Only the hook's own edit shows: the refetch never answers.
        provider.fetchBoardTasks.mockReturnValue(deferred<never>().promise);
        await act(() =>
            board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
        );

        expect(provider.moveTaskTreeToBoard).toHaveBeenCalledTimes(1);
        expect(provider.moveTaskTreeToBoard.mock.calls[0]![0]).toMatchObject({
            subtasks: [
                { status: "doing-2", taskId: "same" },
                { status: "backlog-2", taskId: "none" },
            ],
            targetBoardId: OTHER_BOARD_ID,
            targetSprintId: null,
            targetStatus: "doing-2",
            taskId: "a",
        });
        expect(board.shownIds()).toEqual(["stays"]);
    });

    it("refreshes both Boards, the Board list and Activity", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        const keys = [
            taskKeys.board(PROJECT_ID, OTHER_BOARD_ID),
            targetColumnsKey,
            boardKeys.list(PROJECT_ID),
            activityKey("a"),
        ];
        for (const key of keys) board.client.setQueryData(key, []);
        board.client.setQueryData(targetColumnsKey, targetColumns);
        await act(() =>
            board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
        );
        await settle();

        expect(
            keys.map((key) => board.client.getQueryState(key)?.isInvalidated)
        ).toEqual([true, true, true, true]);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("uses the target columns already loaded", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        board.client.setQueryData(targetColumnsKey, targetColumns);
        await act(() =>
            board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
        );

        expect(fetchBoardColumns).not.toHaveBeenCalled();
    });

    it("loads the target columns when missing, and keeps them", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        await act(() =>
            board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
        );

        expect(fetchBoardColumns).toHaveBeenCalledExactlyOnceWith(
            OTHER_BOARD_ID
        );
        expect(board.client.getQueryData(targetColumnsKey)).toEqual(
            targetColumns
        );
    });

    it.each([
        ["refreshes", "into a Sprint", "sprint", 1],
        ["leaves", "into the Backlog", null, 0],
    ])(
        "%s the target Board's Sprints after a move %s",
        async (_verb, _where, sprintId, refreshes) => {
            const invalidateBoardSprints = vi.fn();
            const board = await mountBoardTasks({
                sprintsPort: {
                    invalidateBoardSprints,
                    useBoardSprints: () => ({ data: [] }),
                },
                tasks: [task("a")],
            });
            await act(() =>
                board.api.moveTaskToOtherBoard(
                    "a",
                    OTHER_BOARD_ID,
                    "doing-2",
                    sprintId
                )
            );

            expect(
                provider.moveTaskTreeToBoard.mock.calls[0]![0].targetSprintId
            ).toBe(sprintId);
            expect(invalidateBoardSprints.mock.calls).toEqual(
                Array.from({ length: refreshes }, () => [
                    board.client,
                    PROJECT_ID,
                    OTHER_BOARD_ID,
                ])
            );
        }
    );

    it("moves a Task only the Project list holds", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(taskKeys.project(PROJECT_ID), [task("a")]);
        await act(() =>
            board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
        );

        expect(provider.moveTaskTreeToBoard).toHaveBeenCalledTimes(1);
    });

    it("does nothing for the Board the Task is on", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        await act(() => board.api.moveTaskToOtherBoard("a", BOARD_ID, "doing"));

        expect(provider.moveTaskTreeToBoard).not.toHaveBeenCalled();
    });

    it.each([
        {
            columns: targetColumns,
            message: "Task not found",
            name: "an unknown Task",
            status: "doing-2",
            tasks: [],
        },
        {
            columns: [],
            message: "Target board has no columns",
            name: "a Board without columns",
            status: "doing-2",
            tasks: [task("a")],
        },
        {
            columns: targetColumns,
            message: TASK_DONE_ERROR.incomplete_subtasks,
            name: "a Task with an open Subtask into Done",
            status: "done-2",
            tasks: [task("a"), task("child", { parentId: "a" })],
        },
        {
            columns: targetColumns,
            message: TASK_DONE_ERROR.open_blocker,
            name: "a blocked Task into Done",
            status: "done-2",
            tasks: [task("a", { blockerIds: ["b"] }), task("b")],
        },
        {
            columns: targetColumns,
            message: TASK_DONE_ERROR.open_blocker,
            name: "a Task whose blocked Subtask lands in Done",
            status: "doing-2",
            tasks: [
                task("a"),
                task("child", {
                    blockerIds: ["b"],
                    parentId: "a",
                    status: "done",
                }),
                task("b"),
            ],
        },
    ])(
        "refuses $name before any write",
        async ({ columns, message, status, tasks }) => {
            fetchBoardColumns.mockResolvedValue(columns);
            const board = await mountBoardTasks({ tasks });

            await act(() =>
                expect(
                    board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, status)
                ).rejects.toThrow(message)
            );
            expect(provider.moveTaskTreeToBoard).not.toHaveBeenCalled();
            expect(board.shownIds()).toEqual(tasks.map((item) => item.id));
        }
    );

    it("keeps the Task on its Board and refreshes when the server refuses", async () => {
        const refusal = new Error("refused");
        provider.moveTaskTreeToBoard.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [task("a")] });
        await act(() =>
            expect(
                board.api.moveTaskToOtherBoard("a", OTHER_BOARD_ID, "doing-2")
            ).rejects.toBe(refusal)
        );
        await settle();

        expect(board.shownIds()).toEqual(["a"]);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });
});
