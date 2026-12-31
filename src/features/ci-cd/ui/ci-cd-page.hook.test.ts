import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CiCdPage } from "./ci-cd-page";

const state = vi.hoisted(() => ({
    auth: { githubAccessToken: null, githubTokenRestoring: false } as {
        githubAccessToken: null | string;
        githubTokenRestoring: boolean;
    },
    repositories: [] as object[],
}));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        i18n: { language: "en" },
        t: (key: string) => key,
    }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: "a" }));
vi.mock("@/features/auth", () => ({ useAuth: () => state.auth }));
vi.mock("@/features/auth/ui", () => ({
    GitHubReconnectButton: () => createElement("button", {}, "reconnect"),
}));
vi.mock("@/features/guest-mode", () => ({ isGuest: () => false }));
vi.mock("@/features/projects", () => ({
    resolveProjectConnectHash: () => "",
    useProject: () => ({
        data: { name: "Widgets", repositories: state.repositories },
        isLoading: false,
    }),
    useProjectAccess: () => ({
        canView: true,
        isLoading: false,
        isSettled: true,
    }),
}));
vi.mock("@/features/ci-cd/model/use-project-builds", () => ({
    useProjectBuilds: () => ({
        builds: [],
        error: null,
        failedRepositoryIds: [],
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetching: false,
        isFetchingNextPage: false,
        isLoading: false,
    }),
}));
vi.mock("@/features/ci-cd/model/use-builds-stats", () => ({
    useBuildsStats: () => ({ stats: undefined }),
}));
vi.mock("@/features/ci-cd/ui/build-log-dialog", () => ({
    BuildLogDialog: () => null,
}));

const renderPage = () =>
    render(createElement(CiCdPage, { projectId: "project-1" }));

beforeEach(() => {
    state.auth = { githubAccessToken: null, githubTokenRestoring: false };
    state.repositories = [
        {
            github_default_branch: "main",
            github_full_name: "org/repo",
            id: "repository-1",
        },
    ];
});

afterEach(cleanup);

describe("CiCdPage without a usable GitHub token", () => {
    it("shows the loading page while the token is being restored", () => {
        state.auth.githubTokenRestoring = true;

        renderPage();

        expect(screen.getByRole("status").getAttribute("aria-busy")).toBe(
            "true"
        );
        expect(screen.queryByText("reconnect")).toBeNull();
    });

    it("asks to reconnect once the restore is over", () => {
        renderPage();

        expect(screen.getByText("reconnect")).toBeTruthy();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("offers to connect a Repository during a restore when there is none", () => {
        state.auth.githubTokenRestoring = true;
        state.repositories = [];

        renderPage();

        expect(screen.getByText("cicd.connectRepo")).toBeTruthy();
    });
});
