import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";
import { supabaseBoardsProvider } from "@/features/boards/api/supabase-boards";
import { sprintKeys, useBoardSprints } from "@/features/sprints";
import { supabaseSprintsProvider } from "@/features/sprints/api/supabase-sprints-provider";
import { supabaseTasksProvider } from "@/features/tasks/api/supabase-tasks";

import { prefetchBoardRoute } from "./prefetch-board-route";

const hover = { preload: true };
const navigation = { preload: false };

const board = { boardId: "board-1", projectId: "project-1" };

function newQueryClient() {
    return new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
}

function spyProviders() {
    return {
        columns: vi
            .spyOn(supabaseBoardsProvider, "fetchBoardColumns")
            .mockResolvedValue([]),
        sprints: vi
            .spyOn(supabaseSprintsProvider, "fetchBoardSprints")
            .mockResolvedValue([]),
        tasks: vi
            .spyOn(supabaseTasksProvider, "fetchBoardTasks")
            .mockResolvedValue({ tasks: [] } as never),
    };
}

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("prefetchBoardRoute", () => {
    it.each([
        ["Tasks", taskKeys.board(board.projectId, board.boardId)],
        ["columns", boardKeys.columns(board.projectId, board.boardId)],
        ["Sprints", sprintKeys.board(board.boardId)],
    ])(
        "fills the cache key the pages read for the Board's %s",
        async (_name, key) => {
            spyProviders();
            const queryClient = newQueryClient();

            await prefetchBoardRoute(queryClient, board, hover);

            expect(queryClient.getQueryData(key)).toBeDefined();
        }
    );

    it("a second prefetch while the data is fresh sends no request", async () => {
        const spies = spyProviders();
        const queryClient = newQueryClient();

        await prefetchBoardRoute(queryClient, board, hover);
        await prefetchBoardRoute(queryClient, board, hover);

        expect(spies.tasks).toHaveBeenCalledTimes(1);
        expect(spies.columns).toHaveBeenCalledTimes(1);
        expect(spies.sprints).toHaveBeenCalledTimes(1);
    });

    it("a page that mounts while the prefetch is in flight sends no second request", async () => {
        const spies = spyProviders();
        const queryClient = newQueryClient();
        const wrapper = ({ children }: { children: ReactNode }) =>
            createElement(
                QueryClientProvider,
                { client: queryClient },
                children
            );

        const prefetch = prefetchBoardRoute(queryClient, board, hover);
        const { result } = renderHook(() => useBoardSprints(board.boardId), {
            wrapper,
        });
        await prefetch;

        await waitFor(() => {
            expect(result.current.isSuccess).toBe(true);
        });
        expect(spies.sprints).toHaveBeenCalledTimes(1);
    });

    it("a navigation fetches again what a hover loaded seconds before", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const spies = spyProviders();
        const queryClient = newQueryClient();
        await prefetchBoardRoute(queryClient, board, hover);

        vi.advanceTimersByTime(10_000);
        await prefetchBoardRoute(queryClient, board, navigation);

        expect(spies.tasks).toHaveBeenCalledTimes(2);
    });

    it("a click right after the hover sends no second request", async () => {
        const spies = spyProviders();
        const queryClient = newQueryClient();

        await prefetchBoardRoute(queryClient, board, hover);
        await prefetchBoardRoute(queryClient, board, navigation);

        expect(spies.tasks).toHaveBeenCalledTimes(1);
    });
});
