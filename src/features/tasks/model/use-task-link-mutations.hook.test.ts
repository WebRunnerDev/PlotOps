import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskKeys } from "@/entities/task";

import {
    mountBoardTasks,
    provider,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

describe("createTaskLink", () => {
    it.each([
        ["relates_to when no kind is given", undefined, "relates_to"],
        ["the kind given", "blocks", "blocks"],
    ] as const)("links with %s", async (_name, kind, saved) => {
        const board = await mountBoardTasks({ tasks: [task("a"), task("b")] });
        await act(() => board.api.createTaskLink("a", "b", kind));

        expect(provider.createTaskLinkRecord).toHaveBeenCalledExactlyOnceWith(
            "a",
            "b",
            saved
        );
    });

    it("refreshes the Board and both Tasks' Activity", async () => {
        const board = await mountBoardTasks({ tasks: [task("a"), task("b")] });
        const keys = ["a", "b", "other"].map((id) => taskKeys.activity(id));
        for (const key of keys) board.client.setQueryData(key, []);
        await act(() => board.api.createTaskLink("a", "b"));

        expect(
            keys.map((key) => board.client.getQueryState(key)?.isInvalidated)
        ).toEqual([true, true, false]);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("rejects when refused", async () => {
        const refusal = new Error("refused");
        provider.createTaskLinkRecord.mockRejectedValue(refusal);
        const board = await mountBoardTasks({ tasks: [task("a")] });

        await act(() =>
            expect(board.api.createTaskLink("a", "b")).rejects.toBe(refusal)
        );
    });
});

describe("deleteTaskLink", () => {
    it("deletes the link and refreshes the Board and every Activity", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        board.client.setQueryData(taskKeys.activity("a"), []);
        await act(() => board.api.deleteTaskLink("link"));

        expect(provider.deleteTaskLinkRecord).toHaveBeenCalledExactlyOnceWith(
            "link"
        );
        expect(
            board.client.getQueryState(taskKeys.activity("a"))?.isInvalidated
        ).toBe(true);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });
});
