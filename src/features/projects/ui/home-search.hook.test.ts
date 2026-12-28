import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Project } from "@/features/projects/model/types";

import { TeamProjectsPage } from "./team-projects-page";
import { TeamsPage } from "./teams-page";

const mocks = vi.hoisted(() => ({
    projects: {} as Record<string, unknown>,
    teams: {} as Record<string, unknown>,
}));

vi.mock("react-i18next", () => ({
    useTranslation: () => ({
        i18n: { language: "en" },
        t: (key: string, options?: { count?: number }) =>
            options?.count === undefined ? key : `${key}:${options.count}`,
    }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: () => null,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth", () => ({
    useAuth: () => ({ githubAccessToken: null, user: { id: "user-1" } }),
}));
vi.mock("@/features/auth/ui", () => ({ GitHubReconnectButton: () => null }));
vi.mock("@/features/guest-mode", () => ({
    isGuest: () => false,
    useIsGuest: () => false,
}));
vi.mock("@/features/mcp-showcase/ui", () => ({ GuestMcpCard: () => null }));
vi.mock("@/features/teams", () => ({
    countOwnedTeams: () => 0,
    TEAMS_OWNED_CAP: 3,
    useTeam: () => ({ data: { id: "t1", name: "Alpha" }, isLoading: false }),
    useTeamAccess: () => ({
        canCreateProject: false,
        canView: true,
        isError: false,
        isLoading: false,
        isSettled: true,
    }),
    useTeams: () => mocks.teams,
}));
vi.mock("@/features/teams/ui", () => ({
    CreateTeamDialog: () => null,
    HomeEmptyPreview: () => null,
    TeamCard: ({ team }: { team: { name: string } }) =>
        createElement("article", { "aria-label": `Team ${team.name}` }),
}));
vi.mock("@/features/projects/model/use-projects", () => ({
    useDeleteProject: () => ({ isPending: false }),
    useProjects: () => mocks.projects,
    useProjectsByTeam: () => mocks.projects,
}));
vi.mock("@/features/projects/ui/add-project-dialog", () => ({
    AddProjectDialog: () => null,
}));
vi.mock("@/features/projects/ui/project-card", () => ({
    ProjectCard: ({ project }: { project: Project }) =>
        createElement("article", { "aria-label": `Project ${project.name}` }),
}));

function cards(): (null | string)[] {
    return screen
        .queryAllByRole("article")
        .map((card) => card.getAttribute("aria-label"));
}

function loaded(data: unknown[]) {
    return { data, isError: false, isLoading: false };
}

function project(name: string, teamId: string, repository?: string) {
    return {
        id: name,
        name,
        repositories: repository ? [{ github_full_name: repository }] : [],
        team_id: teamId,
    } as unknown as Project;
}

function search(value: string) {
    fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
}

beforeEach(() => {
    mocks.teams = loaded([
        { id: "t1", name: "Alpha" },
        { id: "t2", name: "Beta" },
    ]);
    mocks.projects = loaded([
        project("Shop", "t1", "acme/web"),
        project("Alphabet", "t2"),
    ]);
});

afterEach(() => {
    cleanup();
});

describe("Home search, Teams view (TASK-328)", () => {
    it("shows only Teams, and no Projects, before a search", () => {
        render(createElement(TeamsPage));
        expect(cards()).toEqual(["Team Alpha", "Team Beta"]);
    });

    it("finds Teams by name and Projects inside other Teams", () => {
        render(createElement(TeamsPage));
        search("alpha");
        expect(cards()).toEqual(["Team Alpha", "Project Alphabet"]);
        expect(screen.getByRole("status").textContent).toBe(
            "countTeams:1 · countProjects:1"
        );
    });

    it("finds a Project by its Repository", () => {
        render(createElement(TeamsPage));
        search("acme/web");
        expect(cards()).toEqual(["Project Shop"]);
    });

    it("clearing a search without matches brings the Teams back and focuses the field", () => {
        render(createElement(TeamsPage));
        search("zzz");
        expect(cards()).toEqual([]);
        fireEvent.click(screen.getByRole("button", { name: "searchClear" }));
        expect(cards()).toEqual(["Team Alpha", "Team Beta"]);
        expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    });

    it.each([
        { case: "load", isLoading: true },
        {
            case: "wait for the network (fetch paused offline)",
            isLoading: false,
        },
    ])(
        "says the Projects are loading, not nothing found, while they $case",
        ({ isLoading }) => {
            mocks.projects = { data: undefined, isError: false, isLoading };
            render(createElement(TeamsPage));
            search("shop");
            expect(screen.queryByText("searchNoMatchesTitle")).toBeNull();
            expect(screen.getByText("searchLoadingProjects")).toBeTruthy();
        }
    );

    it("says the Projects failed to load, and counts none of them", () => {
        mocks.projects = { data: undefined, isError: true, isLoading: false };
        render(createElement(TeamsPage));
        search("shop");
        expect(screen.queryByText("searchNoMatchesTitle")).toBeNull();
        expect(screen.getByText("projectsError")).toBeTruthy();
        expect(screen.getByRole("status").textContent).toBe("countTeams:0");
    });

    it("shows no Projects heading while the Teams still load", () => {
        mocks.teams = { data: undefined, isError: false, isLoading: true };
        render(createElement(TeamsPage));
        search("shop");
        expect(screen.queryByText("searchProjectsInTeams")).toBeNull();
    });

    it("has no search field for a single Team without Projects", () => {
        mocks.teams = loaded([{ id: "t1", name: "Alpha" }]);
        mocks.projects = loaded([]);
        render(createElement(TeamsPage));
        expect(screen.queryByRole("searchbox")).toBeNull();
    });
});

describe("Home search, All projects view (TASK-328)", () => {
    it("keeps the search from the Teams view and finds Projects by Team name too", () => {
        render(createElement(TeamsPage));
        search("alpha");
        fireEvent.click(
            within(screen.getByRole("group")).getByRole("button", {
                name: "viewAllProjects",
            })
        );
        expect(cards()).toEqual(["Project Shop", "Project Alphabet"]);
    });
});

describe("Team page search (TASK-328)", () => {
    it("does not carry the search over to another Team", () => {
        const { rerender } = render(
            createElement(TeamProjectsPage, { teamId: "t1" })
        );
        search("shop");
        rerender(createElement(TeamProjectsPage, { teamId: "t2" }));
        expect(cards()).toEqual(["Project Shop", "Project Alphabet"]);
    });

    it("shows only the matching Projects of the Team", () => {
        render(createElement(TeamProjectsPage, { teamId: "t1" }));
        search("shop");
        expect(cards()).toEqual(["Project Shop"]);
    });

    it("clearing a search without matches brings the Projects back", () => {
        render(createElement(TeamProjectsPage, { teamId: "t1" }));
        search("zzz");
        expect(cards()).toEqual([]);
        fireEvent.click(screen.getByRole("button", { name: "searchClear" }));
        expect(cards()).toEqual(["Project Shop", "Project Alphabet"]);
    });
});
