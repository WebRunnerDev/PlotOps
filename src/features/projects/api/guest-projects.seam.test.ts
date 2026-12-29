import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProjectRepositoryInput } from "@/features/projects/model/types";

import {
    GUEST_DEMO_API_REPOSITORY_ID,
    GUEST_DEMO_WEB_REPOSITORY_ID,
} from "@/features/guest-mode/lib/guest-demo-ids";
import { resolveProjectsProvider } from "@/features/projects/api/resolve-projects-provider";
import { PROJECT_REPOSITORIES_CAP } from "@/features/projects/model/limits";

function repo(
    id: number,
    name: string,
    branch = "main",
    isPrivate = false
): ProjectRepositoryInput {
    return {
        github_default_branch: branch,
        github_full_name: `plotops-demo/${name}`,
        github_html_url: `https://github.com/plotops-demo/${name}`,
        github_repo_id: id,
        is_private: isPrivate,
    };
}

async function startGuest() {
    const guestMode = await import("@/features/guest-mode");
    await guestMode.startGuestSession();
    const sandbox = guestMode.getGuestSandbox()!;
    return {
        guestMode,
        provider: resolveProjectsProvider(true),
        teamId: sandbox.teams[0]!.id,
    };
}

function stubSessionStorage() {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    });
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("guest Projects with several Repositories (ADR 0035)", () => {
    it("serves «Web + API» with both Repositories, oldest first", async () => {
        const { guestMode, provider } = await startGuest();

        const { data } = await provider.fetchProject(
            guestMode.GUEST_DEMO_PROJECT_ID
        );

        expect(data?.name).toBe("Web + API");
        expect(data?.repositories.map((r) => r.github_full_name)).toEqual([
            "plotops-demo/web",
            "plotops-demo/api",
        ]);
        expect(data?.github_full_name).toBe("plotops-demo/web");
    });

    it("creates a Project with more Repositories than the cap and a seeded Development Board", async () => {
        const { guestMode, provider, teamId } = await startGuest();
        const repositories = [
            repo(1, "a"),
            repo(2, "b", "develop"),
            repo(3, "c"),
            repo(4, "d"),
            repo(5, "e"),
            repo(6, "f"),
        ];
        expect(repositories.length).toBeGreaterThan(PROJECT_REPOSITORIES_CAP);

        const { data, error } = await provider.createProject({
            description: null,
            is_private: false,
            name: "Monorepo split",
            repositories,
            slug: "monorepo-split",
            team_id: teamId,
        });

        expect(error).toBeNull();
        expect(data?.repositories).toHaveLength(6);
        const boards = guestMode
            .getGuestSandbox()!
            .boards.filter((board) => board.projectId === data!.id);
        expect(boards).toHaveLength(1);
        expect(boards[0]!.isDevelopment).toBe(true);
        expect(
            boards[0]!.repositoryBaseBranches.map((entry) => entry.baseBranch)
        ).toEqual(["main", "develop", "main", "main", "main", "main"]);
    });

    it("rejects a repository already linked in the Team as already taken", async () => {
        const { provider, teamId } = await startGuest();

        const { error } = await provider.createProject({
            description: null,
            is_private: false,
            name: "Dup",
            repositories: [repo(999_000_002, "api", "develop")],
            slug: "dup",
            team_id: teamId,
        });

        expect(error).toMatchObject({ name: "AlreadyTakenError" });
    });

    it("links a Repository and seeds its Base branch on every Development Board", async () => {
        const { guestMode, provider } = await startGuest();
        const projectId = guestMode.GUEST_DEMO_PROJECT_ID;

        const { data } = await provider.addProjectRepository(
            projectId,
            repo(999_000_003, "mobile", "trunk")
        );

        expect(data?.repositories).toHaveLength(3);
        const added = data!.repositories[2]!;
        const board = guestMode
            .getGuestSandbox()!
            .boards.find((item) => item.id === guestMode.GUEST_DEMO_BOARD_ID)!;
        expect(board.repositoryBaseBranches).toContainEqual({
            baseBranch: "trunk",
            repositoryId: added.id,
        });
    });

    it.each([
        { case: "no description", description: null, expected: "Public API" },
        {
            case: "an empty description",
            description: "",
            expected: "Public API",
        },
        {
            case: "its own description",
            description: "Our tracker",
            expected: "Our tracker",
        },
    ])(
        "fills the description of a Project with $case only when null or empty (BUG-364)",
        async ({ description, expected }) => {
            const { provider, teamId } = await startGuest();
            const { data: created } = await provider.createProject({
                description,
                is_private: false,
                name: "Described",
                repositories: [],
                slug: "described",
                team_id: teamId,
            });

            const { error } = await provider.fillEmptyProjectDescription(
                created!.id,
                "Public API"
            );

            expect(error).toBeNull();
            const { data } = await provider.fetchProject(created!.id);
            expect(data?.description).toBe(expected);
        }
    );

    it("unlinks a Repository: its Git links and Base branches go, other Repositories stay", async () => {
        const { guestMode, provider } = await startGuest();
        const apiId = GUEST_DEMO_API_REPOSITORY_ID;
        const webId = GUEST_DEMO_WEB_REPOSITORY_ID;

        const { data: count } = await provider.countRepositoryGitLinks(apiId);
        expect(count).toBeGreaterThan(0);
        const apiLinks = guestMode
            .getGuestSandbox()!
            .tasks.flatMap((task) => task.gitLinks ?? [])
            .filter((link) => link.repositoryId === apiId).length;
        expect(apiLinks).toBeGreaterThanOrEqual(count!);

        const { error } = await provider.removeProjectRepository(apiId);
        expect(error).toBeNull();

        const sandbox = guestMode.getGuestSandbox()!;
        const links = sandbox.tasks.flatMap((task) => task.gitLinks ?? []);
        expect(links.some((link) => link.repositoryId === apiId)).toBe(false);
        expect(links.some((link) => link.repositoryId === webId)).toBe(true);
        const feat2 = sandbox.tasks.find((task) => task.key === "FEAT-2")!;
        expect(feat2.gitLinks?.map((link) => link.repositoryId)).toEqual([
            webId,
        ]);
        const board = sandbox.boards.find(
            (item) => item.id === guestMode.GUEST_DEMO_BOARD_ID
        )!;
        expect(
            board.repositoryBaseBranches.map((entry) => entry.repositoryId)
        ).toEqual([webId]);
        expect(
            sandbox.activity.filter(
                (event) => event.metadata.reason === "repository_unlinked"
            )
        ).toHaveLength(apiLinks);
    });

    describe("Project visibility follows its Repositories (#360)", () => {
        it("locks a public Project once a private Repository is linked", async () => {
            const { guestMode, provider } = await startGuest();
            const projectId = guestMode.GUEST_DEMO_PROJECT_ID;

            const before = await provider.fetchProject(projectId);
            expect(before.data?.is_private).toBe(false);

            const { data } = await provider.addProjectRepository(
                projectId,
                repo(999_000_005, "infra", "main", true)
            );

            expect(data?.is_private).toBe(true);
            expect(data?.repositories.at(-1)?.is_private).toBe(true);
        });

        it("unlocks the Project when its last private Repository is unlinked", async () => {
            const { guestMode, provider } = await startGuest();
            const projectId = guestMode.GUEST_DEMO_PROJECT_ID;
            const first = await provider.addProjectRepository(
                projectId,
                repo(999_000_005, "infra", "main", true)
            );
            const second = await provider.addProjectRepository(
                projectId,
                repo(999_000_008, "secrets", "main", true)
            );
            const [infra, secrets] = second.data!.repositories.slice(-2);
            expect(first.data?.is_private).toBe(true);

            await provider.removeProjectRepository(infra!.id);
            const stillPrivate = await provider.fetchProject(projectId);
            expect(stillPrivate.data?.is_private).toBe(true);

            await provider.removeProjectRepository(secrets!.id);
            const unlocked = await provider.fetchProject(projectId);
            expect(unlocked.data?.is_private).toBe(false);
        });

        it("creates a private Project when any of its Repositories is private", async () => {
            const { provider, teamId } = await startGuest();

            const { data } = await provider.createProject({
                description: null,
                is_private: true,
                name: "Mixed",
                repositories: [repo(11, "pub"), repo(12, "priv", "main", true)],
                slug: "mixed",
                team_id: teamId,
            });

            expect(data?.is_private).toBe(true);
            expect(data?.repositories.map((r) => r.is_private)).toEqual([
                false,
                true,
            ]);
        });
    });
});
