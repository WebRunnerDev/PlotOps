import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode, useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    clearGitHubAccessToken,
    getGitHubAccessToken,
    setGitHubAccessToken,
    setGitHubTokenServer,
    subscribeGitHubAccessToken,
} from "@/features/auth/model/github-token";

import { useProjectBuilds } from "./use-project-builds";

vi.mock("@/features/auth", async () => ({
    ...(await vi.importActual("@/features/auth/model/github-token")),
    useAuth: () => ({
        githubAccessToken: useSyncExternalStore(
            subscribeGitHubAccessToken,
            getGitHubAccessToken
        ),
    }),
}));
vi.mock("@/features/guest-mode", () => ({ isGuest: () => false }));
vi.mock("@/features/git-integration", async () =>
    vi.importActual("@/features/git-integration/api/read-github-response")
);

const REPOSITORIES = [
    { defaultBranch: "main", fullName: "org/repo", id: "repository-1" },
];

afterEach(() => {
    cleanup();
    clearGitHubAccessToken();
    setGitHubTokenServer(null);
    vi.unstubAllGlobals();
});

describe("useProjectBuilds", () => {
    it("loads the runs with the server's token after GitHub refused the tab's one", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async (_url: string, init: RequestInit) => {
                const headers = init.headers as Record<string, string>;
                return headers.Authorization === "Bearer ghu_dead"
                    ? new Response("{}", { status: 401 })
                    : Response.json({ total_count: 0, workflow_runs: [] });
            })
        );
        setGitHubTokenServer({
            get: async () => ({
                accessToken: "ghu_live",
                expiresInSec: 28_800,
                ownerUserId: "user-1",
                status: "ok",
            }),
            save: async () => "saved",
        });
        setGitHubAccessToken("ghu_dead", "user-1");
        const client = new QueryClient();

        const { result } = renderHook(
            () => useProjectBuilds("project-1", REPOSITORIES),
            {
                wrapper: ({ children }: { children: ReactNode }) =>
                    createElement(QueryClientProvider, { client }, children),
            }
        );

        await waitFor(() => {
            expect(getGitHubAccessToken()).toBe("ghu_live");
            expect(result.current.isFetching).toBe(false);
        });
        expect(result.current.error).toBeNull();
        expect(client.getQueryCache().getAll()[0]?.state.status).toBe(
            "success"
        );
    });
});
