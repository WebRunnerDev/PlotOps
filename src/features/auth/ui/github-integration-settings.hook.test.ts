import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createElement, useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    clearGitHubAccessToken,
    getGitHubAccessToken,
    type GitHubTokenServer,
    isGitHubTokenRestoring,
    setGitHubAccessToken,
    setGitHubTokenServer,
    subscribeGitHubAccessToken,
} from "@/features/auth/model/github-token";

import { GitHubIntegrationSettings } from "./github-integration-settings";

const { user } = vi.hoisted(() => ({
    user: {
        app_metadata: { provider: "github", providers: ["github"] },
        id: "user-1",
        identities: [],
        user_metadata: {},
    },
}));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/auth/model/use-auth", () => ({
    useAuth: () => ({
        githubAccessToken: useSyncExternalStore(
            subscribeGitHubAccessToken,
            getGitHubAccessToken
        ),
        githubTokenRestoring: useSyncExternalStore(
            subscribeGitHubAccessToken,
            isGitHubTokenRestoring
        ),
        profile: { github_login: "octo" },
        user,
    }),
}));
vi.mock("@/features/auth/ui/github-reconnect-button", () => ({
    GitHubReconnectButton: () => createElement("button", {}, "reconnect"),
}));

/** GitHub refuses the tab's token; the server answers as given. */
function openSettings(token: string, get: GitHubTokenServer["get"]) {
    vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: RequestInit) => {
            const headers = init.headers as Record<string, string>;
            const isRefused = headers.Authorization === `Bearer ${token}`;
            return new Response("{}", { status: isRefused ? 401 : 200 });
        })
    );
    setGitHubTokenServer({ get, save: async () => "saved" });
    setGitHubAccessToken(token, "user-1");
    render(createElement(GitHubIntegrationSettings));
}

afterEach(() => {
    cleanup();
    clearGitHubAccessToken();
    setGitHubTokenServer(null);
    vi.unstubAllGlobals();
});

describe("GitHubIntegrationSettings with a token GitHub refuses", () => {
    it("takes the server's token instead of asking to reconnect", async () => {
        const get = vi.fn<GitHubTokenServer["get"]>(async () => ({
            accessToken: "ghu_live",
            expiresInSec: 28_800,
            ownerUserId: "user-1",
            status: "ok",
        }));

        openSettings("ghu_dead", get);

        await waitFor(() => {
            expect(screen.getByText(/tokenStatus\.valid$/)).toBeTruthy();
        });
        expect(get).toHaveBeenCalledExactlyOnceWith("ghu_dead");
        expect(screen.queryByText("reconnect")).toBeNull();
    });

    it("asks to reconnect an OAuth App token, which the server cannot replace", async () => {
        openSettings("gho_dead", async () => ({ status: "none" }));

        await waitFor(() => {
            expect(screen.getByText("reconnect")).toBeTruthy();
        });
        expect(getGitHubAccessToken()).toBeNull();
    });
});
