import type { ReactNode } from "react";

import {
    focusManager,
    QueryClient,
    QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GitHubApiError } from "@/features/git-integration/api/github-git-api";

const search = vi.hoisted(() => vi.fn());

vi.mock("@/features/auth", () => ({
    useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/features/guest-mode", () => ({ isGuest: () => false }));

vi.mock("@/features/git-integration/api/github-commit-search", () => ({
    searchCommitsByTaskKey: search,
}));

const { useTaskCommits } = await import("./use-git-data");

const options = {
    linkedCommitSha: undefined,
    repositories: [
        { branchName: undefined, fullName: "acme/app", id: "repo-1" },
        { branchName: undefined, fullName: "acme/api", id: "repo-2" },
    ],
    taskKey: "TASK-1",
    token: "token",
};

/** The app's client: data fresh for 30 s, React Query's default retries. */
function appQueryClient() {
    return new QueryClient({
        defaultOptions: { queries: { retryDelay: 0, staleTime: 30_000 } },
    });
}

function renderCommits(queryClient: QueryClient) {
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    return renderHook(() => useTaskCommits(options), { wrapper });
}

afterEach(() => {
    vi.useRealTimers();
    search.mockReset();
});

describe("useTaskCommits commit search", () => {
    it("a Task with two Repositories sends one search for both", async () => {
        search.mockResolvedValue({ "acme/api": [], "acme/app": [] });
        const { result } = renderCommits(appQueryClient());

        await waitFor(() => {
            expect(result.current.isLoading).toBe(false);
        });
        expect(search).toHaveBeenCalledTimes(1);
        expect(search).toHaveBeenCalledWith(
            ["acme/app", "acme/api"],
            "TASK-1",
            "token"
        );
    });

    it("a rate-limited search is sent once, not retried", async () => {
        search.mockRejectedValue(
            new GitHubApiError(
                403,
                "/search/commits",
                "API rate limit exceeded"
            )
        );
        const { result } = renderCommits(appQueryClient());

        await waitFor(() => {
            expect(result.current.isError).toBe(true);
        });
        expect(search).toHaveBeenCalledTimes(1);
    });

    it("a return to the tab after the result went stale does not search again", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        search.mockResolvedValue({});
        const { result } = renderCommits(appQueryClient());
        await waitFor(() => {
            expect(result.current.isLoading).toBe(false);
        });
        vi.advanceTimersByTime(11 * 60_000);

        await act(async () => {
            focusManager.setFocused(false);
            focusManager.setFocused(true);
            // A refetch the focus starts would be under way by now.
            await vi.advanceTimersByTimeAsync(50);
        });

        expect(search).toHaveBeenCalledTimes(1);
        focusManager.setFocused(undefined);
    });

    it("the same Task opened again a few minutes later does not search again", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        search.mockResolvedValue({});
        const queryClient = appQueryClient();
        const first = renderCommits(queryClient);
        await waitFor(() => {
            expect(first.result.current.isLoading).toBe(false);
        });
        first.unmount();

        vi.advanceTimersByTime(5 * 60_000);
        const second = renderCommits(queryClient);
        await waitFor(() => {
            expect(second.result.current.isLoading).toBe(false);
        });

        expect(search).toHaveBeenCalledTimes(1);
    });
});
