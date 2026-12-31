import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AddProjectDialog } from "./add-project-dialog";
import { ConnectProjectRepository } from "./connect-project-repository";

const state = vi.hoisted(() => ({ restoring: false }));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/auth", () => ({
    isGitHubAppUserToken: () => false,
    useAuth: () => ({
        githubAccessToken: null,
        githubTokenRestoring: state.restoring,
        user: { id: "user-1" },
    }),
}));
vi.mock("@/features/auth/ui", () => ({
    GitHubReconnectButton: () =>
        createElement("button", {}, "reconnect-button"),
}));
vi.mock("@/features/guest-mode", () => ({ useIsGuest: () => false }));
vi.mock("@/features/projects/model/use-github-repos", () => ({
    useGitHubRepos: () => ({ data: [], error: null, isLoading: false }),
}));
vi.mock("@/features/projects/model/use-projects", () => ({
    useAddProjectRepository: () => ({ isPending: false }),
    useCreateProject: () => ({ isPending: false }),
    useProjectsByTeam: () => ({ data: [] }),
    useRenameProject: () => ({ isPending: false }),
}));

const PICKERS = [
    [
        "the picker in Project settings",
        () =>
            createElement(ConnectProjectRepository, {
                project: {
                    id: "project-1",
                    name: "Widgets",
                    repositories: [],
                    team_id: "team-1",
                },
            }),
    ],
    [
        "the new Project dialog",
        () =>
            createElement(AddProjectDialog, {
                accessToken: null,
                connectedProjects: [],
                onOpenChange: () => {},
                open: true,
                teamId: "team-1",
                userId: "user-1",
            }),
    ],
] as const;

afterEach(cleanup);

describe("repository pickers without a GitHub token", () => {
    it.each(PICKERS)("%s asks for a GitHub sign-in", (_, picker) => {
        state.restoring = false;

        render(picker());

        expect(screen.getByText(/githubRequired$/)).toBeTruthy();
        expect(screen.getByText("reconnect-button")).toBeTruthy();
    });

    it.each(PICKERS)(
        "%s shows only the connecting button during a restore",
        (_, picker) => {
            state.restoring = true;

            render(picker());

            expect(screen.queryByText(/githubRequired$/)).toBeNull();
            expect(screen.getByText("reconnect-button")).toBeTruthy();
        }
    );
});
