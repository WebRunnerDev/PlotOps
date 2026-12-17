import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";

import { taskKeys } from "@/entities/task";

import {
    BOARD_ID,
    deferred,
    mountBoardTasks,
    PROJECT_ID,
    provider,
    realtimeRow,
    receive,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
    toastError,
} from "./board-tasks.test-helper";

const created = task("created", { title: "New" });

beforeEach(async () => {
    await setUpBoardTasksTest();
    provider.createTaskRecord.mockResolvedValue(created);
});
afterEach(tearDownBoardTasksTest);

describe("createTask", () => {
    it("adds the new Task to the Board and answers with it", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        let answer: Task | undefined;
        await act(async () => {
            answer = await board.api.createTask("todo", "New");
        });

        expect(answer).toEqual(created);
        expect(board.shownIds()).toEqual(["a", "created"]);
    });

    it("sends only the column and title when no option is given", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        await act(() => board.api.createTask("todo", "New"));

        expect(provider.createTaskRecord).toHaveBeenCalledExactlyOnceWith(
            PROJECT_ID,
            BOARD_ID,
            "todo",
            "New",
            undefined,
            undefined,
            {}
        );
        expect(provider.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("sends every option given", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        await act(() =>
            board.api.createTask("todo", "New", {
                assigneeId: null,
                epicColor: "teal",
                epicId: "epic",
                priority: null,
                sprintId: "sprint",
                taskType: "bug",
            })
        );

        expect(provider.createTaskRecord).toHaveBeenCalledExactlyOnceWith(
            PROJECT_ID,
            BOARD_ID,
            "todo",
            "New",
            "bug",
            "sprint",
            {
                assigneeId: null,
                epicColor: "teal",
                epicId: "epic",
                priority: null,
            }
        );
    });

    it("with Realtime live, shows the Task in the Project list and refetches nothing", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        board.client.setQueryData(taskKeys.project(PROJECT_ID), [task("a")]);
        await act(() => board.api.createTask("todo", "New"));
        await settle(REFRESH_MS);

        expect(
            board.client
                .getQueryData<Task[]>(taskKeys.project(PROJECT_ID))
                ?.map((item) => item.id)
        ).toContain("created");
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);
    });

    it("in Guest Mode, refetches the Board", async () => {
        const board = await mountBoardTasks({ guest: true, tasks: [] });
        await act(() => board.api.createTask("todo", "New"));
        await settle();

        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("shows the Task once when the Board already holds it from Realtime", async () => {
        const answer = deferred<Task>();
        provider.createTaskRecord.mockReturnValue(answer.promise);
        const board = await mountBoardTasks({ tasks: [created] });
        act(() => void board.api.createTask("todo", "New"));
        receive("tasks", { eventType: "INSERT", new: realtimeRow(created) });
        answer.resolve({ ...created, title: "From the answer" });
        await settle();

        expect(board.shownIds()).toEqual(["created"]);
        expect(board.cached("created")?.title).toBe("From the answer");
    });

    it("shows the Labels at once and saves them", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        await act(() =>
            board.api.createTask("todo", "New", { labelIds: ["label"] })
        );

        expect(board.cached("created")?.labelIds).toEqual(["label"]);
        expect(provider.updateTaskDetails).toHaveBeenCalledExactlyOnceWith(
            "created",
            {},
            ["label"]
        );
        expect(toastError).not.toHaveBeenCalled();
    });

    it("saves no Labels for an empty list", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        await act(() => board.api.createTask("todo", "New", { labelIds: [] }));

        expect(provider.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("still answers with the Task when its Labels are refused, with a toast", async () => {
        provider.updateTaskDetails.mockRejectedValue(new Error("refused"));
        const board = await mountBoardTasks({ tasks: [] });
        let answer: Task | undefined;
        await act(async () => {
            answer = await board.api.createTask("todo", "New", {
                labelIds: ["label"],
            });
        });
        await settle();

        expect(answer).toEqual(created);
        expect(toastError).toHaveBeenCalledExactlyOnceWith(
            "tasks.labelsApplyFailed"
        );
    });

    it("rejects and adds nothing when the create is refused", async () => {
        const refusal = new Error("refused");
        provider.createTaskRecord.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [task("a")] });

        await act(() =>
            expect(board.api.createTask("todo", "New")).rejects.toBe(refusal)
        );
        expect(board.shownIds()).toEqual(["a"]);
    });
});
