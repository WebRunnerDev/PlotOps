import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Project } from "@/entities/project";
import type { GitHubRepo } from "@/features/projects/model/types";

import { ProjectCard } from "./project-card";

const mocks = vi.hoisted(() => ({
    githubRepos: [] as GitHubRepo[],
    navigate: vi.fn(),
    useGitHubRepos: vi.fn(),
}));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        i18n: { language: "en" },
        t: (key: string) => key,
    }),
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => mocks.navigate,
}));
vi.mock("@/features/auth", () => ({
    useAuth: () => ({ githubAccessToken: "token", user: { id: "user-1" } }),
}));
vi.mock("@/features/projects/model/use-project-access", () => ({
    useProjectAccess: () => ({ canDeleteProject: false, isSettled: true }),
}));
vi.mock("@/features/projects/model/use-github-repos", () => ({
    useGitHubRepos: mocks.useGitHubRepos,
}));

function githubRepo(id: number, description: null | string): GitHubRepo {
    return {
        default_branch: "main",
        description,
        full_name: `acme/repo-${id}`,
        html_url: `https://github.com/acme/repo-${id}`,
        id,
        name: `repo-${id}`,
        owner: { avatar_url: "", login: "acme" },
        private: false,
    };
}

function project(description: null | string): Project {
    return {
        created_at: "2026-12-01T00:00:00.000Z",
        description,
        github_default_branch: "main",
        github_full_name: "acme/repo-1",
        github_html_url: "https://github.com/acme/repo-1",
        github_repo_id: 1,
        id: "project-1",
        is_private: false,
        name: "Widgets",
        owner_id: "owner-1",
        repositories: [
            {
                github_default_branch: "main",
                github_full_name: "acme/repo-1",
                github_html_url: "https://github.com/acme/repo-1",
                github_repo_id: 1,
                id: "repository-1",
                is_private: false,
            },
        ],
        slug: "widgets",
        team_id: "team-1",
        updated_at: "2026-12-01T00:00:00.000Z",
    };
}

beforeEach(() => {
    mocks.useGitHubRepos.mockImplementation(() => ({
        data: mocks.githubRepos,
    }));
});

afterEach(() => {
    cleanup();
});

describe("ProjectCard description (BUG-364)", () => {
    it("shows its repository's GitHub description when the Project has none", () => {
        mocks.githubRepos = [githubRepo(1, "Widgets app")];

        render(createElement(ProjectCard, { project: project(null) }));

        expect(screen.getByText("Widgets app")).toBeTruthy();
        expect(mocks.useGitHubRepos).toHaveBeenCalledWith("token", "user-1");
    });

    it("shows the Project's own description over its repository's", () => {
        mocks.githubRepos = [githubRepo(1, "Widgets app")];

        render(createElement(ProjectCard, { project: project("Our tracker") }));

        expect(screen.getByText("Our tracker")).toBeTruthy();
        expect(screen.queryByText("Widgets app")).toBeNull();
    });

    it("shows no description while the GitHub list has not loaded", () => {
        mocks.useGitHubRepos.mockImplementation(() => ({ data: undefined }));

        const { container } = render(
            createElement(ProjectCard, { project: project(null) })
        );

        expect(container.querySelector("p.line-clamp-2")).toBeNull();
    });
});
