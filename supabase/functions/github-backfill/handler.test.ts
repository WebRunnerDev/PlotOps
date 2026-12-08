import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import type { DatabaseClient } from "../_shared/database-client.ts";

import {
    createFakeSupabase,
    type FakeRead,
    type Tables,
} from "../github-webhook/fake-supabase.test-helper";
import { createGithubBackfillHandler } from "./handler";

const APP_ORIGIN = "https://plotops.webrunner.dev";
const PROJECT_ID = "6f1c2c1e-6d0b-4a8e-9a57-6c5d1c7c1a11";

const PRIVATE_KEY = generateKeyPairSync("rsa", { modulusLength: 2048 })
    .privateKey.export({ format: "pem", type: "pkcs1" })
    .toString();

const REPOSITORY = {
    github_full_name: "acme/web",
    github_repo_id: 101,
    id: "repo-web",
    project_id: "project-1",
};

const reply = (body: unknown, status = 200) => Response.json(body, { status });

/** GitHub: App installed on acme/web, two open PRs, three branches. */
function github(options: { installed?: boolean } = {}) {
    return vi.fn(async (url: string) => {
        if (url.endsWith("/repos/acme/web/installation")) {
            return options.installed === false
                ? reply({}, 404)
                : reply({ id: 77 });
        }
        if (url.endsWith("/app/installations/77/access_tokens")) {
            return reply({ token: "ghs_x" }, 201);
        }
        if (url.includes("/repos/acme/web/pulls?")) {
            return reply([
                {
                    body: null,
                    head: { ref: "fix-login" },
                    html_url: "https://github.com/acme/web/pull/11",
                    number: 11,
                    title: "TASK-1: Fix login",
                },
                {
                    body: "",
                    head: { ref: "TASK-3-old" },
                    html_url: "https://github.com/acme/web/pull/12",
                    number: 12,
                    title: "Unlinked by hand",
                },
            ]);
        }
        if (url.includes("/repos/acme/web/branches?")) {
            return reply([
                { name: "main" },
                { name: "fix-login" },
                { name: "TASK-2-api" },
            ]);
        }
        return reply({}, 404);
    }) as unknown as typeof fetch;
}

/** Reads asking other Teams' Repositories for the PR number or branch. */
function holdReads(reads: FakeRead[]) {
    return reads.filter(
        (read) =>
            read.table === "task_git_links" &&
            read.columns.includes("branch_name")
    );
}

function request(body?: unknown): Request {
    return new Request("https://edge.test/github-backfill", {
        body: JSON.stringify(body ?? { projectId: PROJECT_ID }),
        headers: {
            Authorization: "Bearer jwt",
            "Content-Type": "application/json",
            Origin: APP_ORIGIN,
        },
        method: "POST",
    });
}

function seed(): Tables {
    return {
        activity_log: [],
        project_repositories: [
            { github_repo_id: 101, id: "repo-web", project_id: "project-1" },
        ],
        task_git_link_dismissals: [
            {
                id: "dismissal-t3-pr-12",
                kind: "pr",
                repository_id: "repo-web",
                task_id: "t3",
                value: "12",
            },
        ],
        task_git_links: [],
        tasks: [
            { id: "t1", key: 1, project_id: "project-1", task_key: "TASK-1" },
            { id: "t2", key: 2, project_id: "project-1", task_key: "TASK-2" },
            { id: "t3", key: 3, project_id: "project-1", task_key: "TASK-3" },
        ].map((row) => ({
            archived_at: null,
            board_id: "board-1",
            parent_id: null,
            status: "todo",
            ...row,
        })),
    };
}

function setup(
    options: {
        canEdit?: boolean;
        env?: Record<string, string>;
        fetchImpl?: typeof fetch;
    } = {}
) {
    const tables = seed();
    const service = createFakeSupabase(tables);
    const handler = createGithubBackfillHandler({
        cors: {
            allowedOrigins: [APP_ORIGIN],
            allowHeaders: "authorization, content-type",
        },
        createServiceClient: () => service.client,
        createUserClient: () => userClient({ canEdit: options.canEdit }),
        env: (name) =>
            (options.env ?? {
                GITHUB_APP_ID: "123",
                GITHUB_APP_PRIVATE_KEY: PRIVATE_KEY,
            })[name],
        fetchImpl: options.fetchImpl ?? github(),
        nowSec: () => 1_000_000,
        rateLimiter: { check: async () => ({ allowed: true }) },
    });
    return { handler, reads: service.reads, tables };
}

function userClient(options: { canEdit?: boolean } = {}) {
    const query = {
        eq: vi.fn(() => query),
        // eslint-disable-next-line unicorn/no-thenable -- PostgREST builders are awaited
        then: (resolve: (value: unknown) => unknown) =>
            resolve({ data: [REPOSITORY], error: null }),
    };
    return {
        auth: {
            getUser: vi.fn(async () => ({
                data: { user: { id: "user-1" } },
                error: null,
            })),
        },
        from: vi.fn(() => ({ select: () => query })),
        rpc: vi.fn(async () => ({
            data: options.canEdit ?? true,
            error: null,
        })),
    } as unknown as DatabaseClient;
}

const linkOf = (tables: Tables, taskId: string) =>
    tables.task_git_links.find((row) => row.task_id === taskId);

/**
 * TASK-4 stores PR #9 and TASK-5 stores PR #10 as `open`; GitHub has #9
 * merged into the Base branch and #10 closed without merge.
 */
function setupStalePulls(options: { githubFails?: number } = {}) {
    const pulls: Record<string, unknown> = {
        "/pulls/9": {
            base: { ref: "main" },
            body: null,
            head: { ref: "fix/review" },
            html_url: "https://github.com/acme/web/pull/9",
            merged_at: "2026-11-27T09:51:48Z",
            number: 9,
            state: "closed",
            title: "TASK-6: Review fixes",
        },
        "/pulls/10": {
            base: { ref: "main" },
            body: null,
            head: { ref: "spike" },
            html_url: "https://github.com/acme/web/pull/10",
            merged_at: null,
            number: 10,
            state: "closed",
            title: "Spike",
        },
    };
    const openPullsFetch = github();
    const fetchImpl = vi.fn(async (url: string) => {
        if (url.endsWith(`/repos/acme/web/pulls/${options.githubFails}`)) {
            return reply({ message: "Server Error" }, 502);
        }
        const pull = Object.entries(pulls).find(([path]) =>
            url.endsWith(`/repos/acme/web${path}`)
        );
        return pull ? reply(pull[1]) : openPullsFetch(url);
    }) as unknown as typeof fetch;
    const { handler, reads, tables } = setup({ fetchImpl });
    Object.assign(tables, {
        board_columns: [
            { board_id: "board-1", id: "todo", is_done: false, position: 0 },
            { board_id: "board-1", id: "done", is_done: true, position: 1 },
        ],
        board_repositories: [
            {
                base_branch: "main",
                board_id: "board-1",
                repository_id: "repo-web",
            },
        ],
        boards: [
            {
                id: "board-1",
                merge_target_column_id: null,
                merge_target_mode: "last_column",
            },
        ],
    });
    for (const [id, taskKey, pr] of [
        ["t4", "TASK-4", 9],
        ["t5", "TASK-5", 10],
    ] as const) {
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id,
            parent_id: null,
            project_id: "project-1",
            status: "done",
            task_key: taskKey,
        });
        tables.task_git_links.push({
            branch_name: null,
            id: `${id}-link`,
            pr_number: pr,
            pr_state: "open",
            pr_url: null,
            project_id: "project-1",
            repository_id: "repo-web",
            task_id: id,
        });
    }
    return { fetchImpl, handler, reads, tables };
}

describe("github-backfill handler", () => {
    it("links open PRs and branches that carry a task key", async () => {
        const { handler, tables } = setup();
        const response = await handler(request());

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            configured: true,
            linked: 2,
            repositories: [{ id: "repo-web", status: "synced" }],
            updated: 0,
        });
        expect(linkOf(tables, "t1")).toMatchObject({
            branch_name: "fix-login",
            pr_number: 11,
            pr_state: "open",
        });
        expect(linkOf(tables, "t2")).toMatchObject({
            branch_name: "TASK-2-api",
            pr_number: null,
        });
        // TASK-3's PR was unlinked by hand: not brought back.
        expect(linkOf(tables, "t3")).toBeUndefined();
        expect(
            tables.activity_log.map(
                (row) => (row.metadata as { auto_link?: unknown }).auto_link
            )
        ).toEqual([{ key: "TASK-1" }, { key: "TASK-2" }]);
    });

    it("is idempotent", async () => {
        const { handler, tables } = setup();
        await handler(request());
        const second = await handler(request());

        expect(await second.json()).toMatchObject({ linked: 0 });
        expect(tables.activity_log).toHaveLength(2);
    });

    it("gives a second open PR from a bound branch its own Git link", async () => {
        // Two forks opened PRs from branches named `shared`; TASK-2 holds
        // that branch without a PR.
        const openPulls = [11, 12].map((number) => ({
            body: null,
            head: { ref: "shared" },
            html_url: `https://github.com/acme/web/pull/${number}`,
            number,
            title: "Fork PR",
        }));
        const githubFetch = github();
        const fetchImpl = vi.fn(async (url: string) =>
            url.includes("/repos/acme/web/pulls?")
                ? reply(openPulls)
                : githubFetch(url)
        ) as unknown as typeof fetch;
        const { handler, tables } = setup({ fetchImpl });
        tables.task_git_links.push({
            branch_name: "shared",
            id: "t2-shared",
            pr_number: null,
            pr_state: null,
            pr_url: null,
            project_id: "project-1",
            repository_id: "repo-web",
            task_id: "t2",
        });

        await handler(request());

        expect(
            tables.task_git_links
                .filter((row) => row.task_id === "t2")
                .map((row) => [row.branch_name, row.pr_number])
        ).toEqual([
            ["shared", 11],
            ["shared", 12],
            ["TASK-2-api", null],
        ]);
    });

    it("reads no Tasks again for fork PRs from one head that name no key and change nothing", async () => {
        // Three forks opened PRs from branches named `patch-1`; TASK-2
        // already holds each of them, open.
        const openPulls = [21, 22, 23].map((number) => ({
            body: null,
            head: { ref: "patch-1" },
            html_url: `https://github.com/acme/web/pull/${number}`,
            number,
            title: "Fix typo",
        }));
        const githubFetch = github();
        const fetchImpl = vi.fn(async (url: string) =>
            url.includes("/repos/acme/web/pulls?")
                ? reply(openPulls)
                : githubFetch(url)
        ) as unknown as typeof fetch;
        const { handler, reads, tables } = setup({ fetchImpl });
        for (const pull of openPulls) {
            tables.task_git_links.push({
                branch_name: "patch-1",
                id: `t2-pr-${pull.number}`,
                pr_number: pull.number,
                pr_state: "open",
                pr_url: pull.html_url,
                project_id: "project-1",
                repository_id: "repo-web",
                task_id: "t2",
            });
        }

        await handler(request());

        // One load: a page of Tasks and the empty page that ends it.
        expect(
            reads.filter(
                (read) =>
                    read.table === "tasks" &&
                    read.columns.includes("task_git_links (")
            )
        ).toHaveLength(2);
    });

    it("reads the Repository's Tasks once for all the PRs and branches it replays", async () => {
        // One open PR and one branch to link, two stale PRs to heal.
        const { handler, reads } = setupStalePulls();

        const response = await handler(request());

        expect(await response.json()).toMatchObject({ linked: 2, updated: 2 });
        const taskReads = reads.filter(
            (read) =>
                read.table === "tasks" &&
                read.columns.includes("task_git_links (")
        );
        // One load: a page of Tasks and the empty page that ends it. Then
        // only the Task the PR replay linked is read again.
        expect(
            taskReads.filter((read) => !read.filters.includes("in id"))
        ).toHaveLength(2);
        expect(
            taskReads.filter((read) => read.filters.includes("in id"))
        ).toHaveLength(1);
    });

    it("looks up other Teams' Repositories once per backfill, and nothing per PR in a single-Team Project", async () => {
        // Two open PRs and a branch matched by task key: each would need the
        // other-Teams check if there were other Teams.
        const { handler, reads } = setup();

        const response = await handler(request());

        expect(await response.json()).toMatchObject({ linked: 2 });
        expect(
            reads.filter((read) => read.table === "project_repositories")
        ).toHaveLength(1);
        // No hold query: no other Team's Repository to ask.
        expect(holdReads(reads)).toEqual([]);
    });

    it("leaves a PR another Team's Repository holds to it, asking once per PR", async () => {
        const { handler, reads, tables } = setup();
        tables.project_repositories.push({
            github_repo_id: 101,
            id: "repo-web-team-2",
            project_id: "project-2",
        });
        // Team 2's own task holds PR 11.
        tables.task_git_links.push({
            branch_name: "fix-login",
            id: "team-2-link",
            pr_number: 11,
            pr_state: "open",
            pr_url: null,
            project_id: "project-2",
            repository_id: "repo-web-team-2",
            task_id: "team-2-task",
        });

        const response = await handler(request());

        // Only branch TASK-2-api: PR 11 stays with Team 2.
        expect(await response.json()).toMatchObject({ linked: 1 });
        expect(linkOf(tables, "t1")).toBeUndefined();
        expect(
            reads.filter((read) => read.table === "project_repositories")
        ).toHaveLength(1);
        // PR 11, PR 12 (matched by key, then dismissed) and branch TASK-2-api.
        expect(holdReads(reads)).toHaveLength(3);
    });

    // BUG-178: LMS#308 merged on GitHub, its Git link kept `open` for good.
    it("brings a Git link stored open up to GitHub's merged or closed state", async () => {
        const { handler, tables } = setupStalePulls();

        const response = await handler(request());

        expect(await response.json()).toMatchObject({ linked: 2, updated: 2 });
        expect(linkOf(tables, "t4")?.pr_state).toBe("merged");
        expect(linkOf(tables, "t5")?.pr_state).toBe("closed");
    });

    it("corrects the stored state only: no column move, no new link by key", async () => {
        const { handler, tables } = setupStalePulls();
        // Someone moved TASK-4 back after the merge; TASK-6 is named in the
        // PR title but was never linked to it.
        tables.tasks.find((task) => task.id === "t4")!.status = "todo";
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id: "t6",
            parent_id: null,
            project_id: "project-1",
            status: "todo",
            task_key: "TASK-6",
        });

        await handler(request());

        expect(linkOf(tables, "t4")?.pr_state).toBe("merged");
        expect(tables.tasks.find((task) => task.id === "t4")?.status).toBe(
            "todo"
        );
        expect(linkOf(tables, "t6")).toBeUndefined();
    });

    it("counts a Task healed through two PRs once", async () => {
        const { handler, tables } = setupStalePulls();
        // TASK-4 is also bound to #10, next to TASK-5.
        tables.task_git_links.push({
            branch_name: null,
            id: "t4-link-10",
            pr_number: 10,
            pr_state: "open",
            pr_url: null,
            project_id: "project-1",
            repository_id: "repo-web",
            task_id: "t4",
        });

        const response = await handler(request());

        expect(await response.json()).toMatchObject({ updated: 2 });
        expect(
            tables.task_git_links
                .filter((row) => row.task_id === "t4")
                .map((row) => row.pr_state)
                .toSorted()
        ).toEqual(["closed", "merged"]);
    });

    it("heals the other stale PRs when GitHub fails on one", async () => {
        // #10 is healed first (newest first) and GitHub answers 502 for it.
        const { handler, tables } = setupStalePulls({ githubFails: 10 });

        const response = await handler(request());

        expect(await response.json()).toMatchObject({
            repositories: [{ id: "repo-web", status: "synced" }],
            updated: 1,
        });
        expect(linkOf(tables, "t4")?.pr_state).toBe("merged");
        expect(linkOf(tables, "t5")?.pr_state).toBe("open");
    });

    it("skips stale links of archived Tasks", async () => {
        const { fetchImpl, handler, tables } = setupStalePulls();
        for (const task of tables.tasks) task.archived_at = "2026-12-01";

        await handler(request());

        const calls = vi
            .mocked(fetchImpl)
            .mock.calls.map(([url]) => String(url));
        expect(calls.some((url) => /\/pulls\/(9|10)$/.test(url))).toBe(false);
    });

    it("reports a Repository without the App as not installed", async () => {
        const { handler, tables } = setup({
            fetchImpl: github({ installed: false }),
        });
        const response = await handler(request());

        expect(await response.json()).toMatchObject({
            linked: 0,
            repositories: [{ id: "repo-web", status: "not_installed" }],
        });
        expect(tables.task_git_links).toEqual([]);
    });

    it("answers configured: false without App credentials", async () => {
        const fetchImpl = vi.fn() as unknown as typeof fetch;
        const { handler } = setup({ env: {}, fetchImpl });
        const response = await handler(request());

        expect(await response.json()).toMatchObject({
            configured: false,
            linked: 0,
        });
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("refuses callers who cannot edit Tasks", async () => {
        const fetchImpl = vi.fn() as unknown as typeof fetch;
        const { handler } = setup({ canEdit: false, fetchImpl });
        const response = await handler(request());

        expect(response.status).toBe(403);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("rejects a request without a bearer token or with a bad body", async () => {
        const { handler } = setup();
        const anonymous = new Request("https://edge.test/github-backfill", {
            body: "{}",
            method: "POST",
        });

        const unauthorized = await handler(anonymous);
        const invalid = await handler(request({ projectId: "x" }));

        expect(unauthorized.status).toBe(401);
        expect(invalid.status).toBe(400);
    });
});
