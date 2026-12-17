import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskKeys } from "@/entities/task";

import {
    BOARD_ID,
    boardCacheOf,
    deferred,
    mountBoardTasks,
    openChannels,
    OTHER_BOARD_ID,
    PROJECT_ID,
    provider,
    realtimeRow,
    receive,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
} from "./board-tasks.test-helper";
import { useBoardTasks } from "./use-board-tasks";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

describe("useBoardTasks: the Board's Tasks", () => {
    it("loads the Tasks of the Board", async () => {
        const answer = deferred<ReturnType<typeof boardCacheOf>>();
        provider.fetchBoardTasks.mockReturnValue(answer.promise);
        const board = await mountBoardTasks();

        expect(provider.fetchBoardTasks).toHaveBeenCalledExactlyOnceWith(
            BOARD_ID
        );
        expect(board.api).toMatchObject({
            error: null,
            isLoading: true,
            tasks: [],
            tasksReady: false,
        });

        answer.resolve(boardCacheOf([task("a"), task("b")]));
        await settle();

        expect(board.shownIds()).toEqual(["a", "b"]);
        expect(board.api).toMatchObject({ isLoading: false, tasksReady: true });
        expect(board.api.load).toMatchObject({ hasData: true, isError: false });
    });

    it("is ready with an empty Board", async () => {
        const board = await mountBoardTasks({ tasks: [] });

        expect(board.api).toMatchObject({ tasks: [], tasksReady: true });
    });

    it.each([
        ["Board", { boardId: "" }],
        ["Project", { projectId: "" }],
    ])("reads nothing without a %s", async (_name, ids) => {
        await mountBoardTasks(ids);

        expect(provider.fetchBoardTasks).not.toHaveBeenCalled();
    });

    it("reports a failed load, and refetch tries again", async () => {
        const failure = new Error("offline");
        provider.fetchBoardTasks.mockRejectedValueOnce(failure);
        const board = await mountBoardTasks();

        expect(board.api).toMatchObject({ error: failure, tasksReady: false });
        expect(board.api.load).toMatchObject({ hasData: false, isError: true });

        provider.fetchBoardTasks.mockResolvedValue(boardCacheOf([task("a")]));
        act(() => void board.api.refetch());
        await settle();

        expect(board.shownIds()).toEqual(["a"]);
        expect(board.api.error).toBeNull();
    });

    it("keeps the Tasks shown when a refetch fails", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        provider.fetchBoardTasks.mockRejectedValueOnce(new Error("offline"));
        act(() => void board.api.refetch());
        await settle();

        expect(board.shownIds()).toEqual(["a"]);
        expect(board.api.tasksReady).toBe(true);
    });
});

describe("useBoardTasks: Realtime", () => {
    it("subscribes to the Project's Tasks and Git links", async () => {
        await mountBoardTasks({ tasks: [] });

        expect(openChannels()).toHaveLength(1);
        expect(
            openChannels()[0]!.handlers.map((handler) => handler.config)
        ).toEqual(
            ["tasks", "task_git_links"].map((table) =>
                expect.objectContaining({
                    event: "*",
                    filter: `project_id=eq.${PROJECT_ID}`,
                    table,
                })
            )
        );
    });

    it("shares one channel between mounts until the last one leaves", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        const second = renderHook(() => useBoardTasks(PROJECT_ID, BOARD_ID), {
            wrapper: board.wrapper,
        });
        await settle();
        expect(openChannels()).toHaveLength(1);

        board.unmount();
        expect(openChannels()).toHaveLength(1);

        second.unmount();
        expect(openChannels()).toHaveLength(0);
    });

    // The command palette on a Project page without a Board (the List page):
    // its mount is what keeps that page's Tasks live.
    it("subscribes for a Project without a Board", async () => {
        await mountBoardTasks({ boardId: "" });

        expect(openChannels()).toHaveLength(1);
    });

    it("subscribes to nothing without a Project", async () => {
        await mountBoardTasks({ projectId: "" });

        expect(openChannels()).toHaveLength(0);
    });

    it("subscribes to nothing in Guest Mode", async () => {
        await mountBoardTasks({ guest: true, tasks: [] });

        expect(openChannels()).toHaveLength(0);
    });

    it("moves to the next Project's channel", async () => {
        const board = await mountBoardTasks({ tasks: [] });
        board.showBoard(OTHER_BOARD_ID, "project-2");
        await settle();

        expect(openChannels()).toHaveLength(1);
        expect(openChannels()[0]!.topic).toMatch(/^tasks:project-2:/);
    });

    it("shows another Member's move without a refetch", async () => {
        const moved = task("a");
        const board = await mountBoardTasks({ tasks: [moved] });

        receive("tasks", {
            eventType: "UPDATE",
            new: realtimeRow(moved, { status: "doing" }),
        });
        await settle(REFRESH_MS);

        expect(board.cached("a")?.status).toBe("doing");
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);
    });

    it("shows a new Git link without a refetch", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });

        receive("task_git_links", {
            eventType: "INSERT",
            new: {
                branch_name: "feat/a",
                created_at: "2026-12-02T00:00:00.000Z",
                id: "link-1",
                pr_number: null,
                pr_state: null,
                pr_url: null,
                project_id: PROJECT_ID,
                repository_id: "repository-1",
                task_id: "a",
            },
        });
        await settle(REFRESH_MS);

        expect(board.cached("a")?.gitLinks).toEqual([
            expect.objectContaining({ branchName: "feat/a", id: "link-1" }),
        ]);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);
    });

    it("refetches the Board for a DELETE that names no row", async () => {
        await mountBoardTasks({ tasks: [task("a")] });

        receive("tasks", { eventType: "DELETE" });
        await settle(REFRESH_MS);

        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("refetches the Board once the channel is back after an error", async () => {
        await mountBoardTasks({ tasks: [task("a")] });
        const channel = openChannels()[0]!;

        channel.onStatus?.("SUBSCRIBED");
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(1);

        channel.onStatus?.("CHANNEL_ERROR");
        channel.onStatus?.("SUBSCRIBED");
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    // Back on the Board before the wait would have ended, it must not be
    // taken for fresh.
    it("left with a refresh waiting, leaves the Board stale at once", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        receive("tasks", { eventType: "DELETE" });
        board.unmount();

        expect(
            board.client.getQueryState(taskKeys.board(PROJECT_ID, BOARD_ID))
                ?.isInvalidated
        ).toBe(true);
    });
});
