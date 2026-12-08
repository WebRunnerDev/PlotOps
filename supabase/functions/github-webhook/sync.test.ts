import { beforeEach, describe, expect, it } from "vitest";

import type { DatabaseClient } from "../_shared/database-client.ts";

import {
    createFakeSupabase,
    type Row,
    type Tables,
} from "./fake-supabase.test-helper";
import { loadCandidateTasks, type RepositoryReference } from "./git-links";
import {
    syncClosedPullRequest,
    syncCreatedBranch,
    syncMergedPullRequest,
    syncOpenedPullRequest,
    syncReopenedPullRequest,
} from "./sync";

const WEB = { github: 101, id: "repo-web", name: "acme/web" };
/** WEB as the `project_repositories` row of Team 1's Project. */
const TEAM_1_WEB = { id: WEB.id, project_id: "project-1" };
const API = { github: 202, id: "repo-api", name: "acme/api" };

function addLink(
    tables: Tables,
    taskId: string,
    repo: typeof WEB,
    link: { branch_name?: string; pr_number?: number; pr_state?: string }
) {
    tables.task_git_links.push({
        branch_name: null,
        id: `${taskId}:${repo.id}:${tables.task_git_links.length}`,
        pr_number: null,
        pr_state: null,
        pr_url: null,
        project_id: "project-1",
        repository_id: repo.id,
        task_id: taskId,
        ...link,
    });
}

function addTask(tables: Tables, id: string, taskKey: string) {
    tables.tasks.push({
        archived_at: null,
        board_id: "board-1",
        id,
        parent_id: null,
        position: 0,
        project_id: "project-1",
        status: "review",
        task_key: taskKey,
    });
}

/**
 * A backfill's scope: `repository`'s Tasks read once, and the other Teams'
 * Repositories of the same GitHub repository.
 */
async function backfillScope(
    client: DatabaseClient,
    repository: RepositoryReference,
    siblings: RepositoryReference[]
) {
    return {
        candidates: await loadCandidateTasks(client, repository),
        repository,
        siblings,
    };
}

function link(tables: Tables, taskId: string, repo: typeof WEB) {
    return links(tables, taskId, repo)[0];
}

function links(tables: Tables, taskId: string, repo: typeof WEB) {
    return tables.task_git_links.filter(
        (row) => row.task_id === taskId && row.repository_id === repo.id
    );
}

function payload(
    repo: typeof WEB,
    pr: {
        base?: string;
        body?: string;
        head: string;
        merged?: boolean;
        number: number;
        title?: string;
    },
    action = "closed"
) {
    return {
        action,
        pull_request: {
            base: { ref: pr.base ?? (repo === WEB ? "main" : "develop") },
            body: pr.body,
            head: { ref: pr.head },
            html_url: `https://github.com/${repo.name}/pull/${pr.number}`,
            merged: pr.merged ?? (action === "closed" ? true : undefined),
            number: pr.number,
            title: pr.title,
        },
        repository: { full_name: repo.name, id: repo.github },
    };
}

function seed(): Tables {
    return {
        activity_log: [],
        board_columns: [
            {
                board_id: "board-1",
                id: "todo",
                is_done: false,
                name: "To do",
                position: 0,
            },
            {
                board_id: "board-1",
                id: "review",
                is_done: false,
                name: "Review",
                position: 1,
            },
            {
                board_id: "board-1",
                id: "done",
                is_done: true,
                name: "Done",
                position: 2,
            },
        ],
        board_repositories: [
            { base_branch: "main", board_id: "board-1", repository_id: WEB.id },
            {
                base_branch: "develop",
                board_id: "board-1",
                repository_id: API.id,
            },
        ],
        boards: [
            {
                id: "board-1",
                merge_target_column_id: null,
                merge_target_mode: "last_column",
            },
        ],
        project_repositories: [
            { github_repo_id: WEB.github, id: WEB.id, project_id: "project-1" },
            { github_repo_id: API.github, id: API.id, project_id: "project-1" },
        ],
        task_git_links: [],
        tasks: [],
    };
}

const status = (tables: Tables, id: string) =>
    tables.tasks.find((task) => task.id === id)?.status;

/** For suites that assert on Tasks and Git links, not on logs. */
const ignoreLog = () => {};

describe("github-webhook sync across Repositories", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const logs: Row[] = [];
    const log = (fields: Row) => logs.push(fields);

    beforeEach(() => {
        tables = seed();
        fake = createFakeSupabase(tables);
        logs.length = 0;
    });

    it("maps equal PR numbers in two Repositories to different Tasks", async () => {
        addTask(tables, "web-task", "TASK-1");
        addTask(tables, "api-task", "TASK-2");
        addLink(tables, "web-task", WEB, { pr_number: 12, pr_state: "open" });
        addLink(tables, "api-task", API, { pr_number: 12, pr_state: "open" });

        const result = await syncMergedPullRequest(
            fake.client,
            payload(API, { head: "feature/no-key", number: 12 }),
            log
        );

        expect(result).toMatchObject({ skipped: false, taskId: "api-task" });
        expect(status(tables, "api-task")).toBe("done");
        expect(status(tables, "web-task")).toBe("review");
        expect(link(tables, "web-task", WEB)?.pr_state).toBe("open");
    });

    it("waits for the second PR before moving a Task", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 1, pr_state: "open" });
        addLink(tables, "t1", API, { pr_number: 2, pr_state: "open" });

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/TASK-1-ui", number: 1 }),
            log
        );

        expect(link(tables, "t1", WEB)?.pr_state).toBe("merged");
        expect(status(tables, "t1")).toBe("review");
        expect(fake.rpcCalls).toEqual([]);
        // The first merge records the PR change only.
        expect(tables.activity_log).toHaveLength(1);
        expect(
            (tables.activity_log[0].metadata as { changes: Row[] }).changes
        ).toEqual([expect.objectContaining({ field: "pr" })]);

        // Redelivery of the first merge changes nothing.
        expect(
            await syncMergedPullRequest(
                fake.client,
                payload(WEB, { head: "feature/TASK-1-ui", number: 1 }),
                log
            )
        ).toMatchObject({ reason: "pending_prs", skipped: true });

        await syncMergedPullRequest(
            fake.client,
            payload(API, { head: "feature/TASK-1-api", number: 2 }),
            log
        );

        expect(status(tables, "t1")).toBe("done");
        // The move's Activity row and Notifications come from the `tasks`
        // trigger (ADR 0039); the webhook logs the PR change only.
        expect(fake.rpcCalls).toEqual([]);
        expect(
            (tables.activity_log[1].metadata as { changes: Row[] }).changes
        ).toEqual([expect.objectContaining({ field: "pr" })]);
    });

    it("moves on the first PR when the second closes without merge", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 1, pr_state: "open" });
        addLink(tables, "t1", API, { pr_number: 2, pr_state: "open" });

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/TASK-1-ui", number: 1 }),
            log
        );
        expect(status(tables, "t1")).toBe("review");

        await syncClosedPullRequest(
            fake.client,
            payload(API, {
                head: "feature/TASK-1-api",
                merged: false,
                number: 2,
            }),
            log
        );

        expect(link(tables, "t1", API)?.pr_state).toBe("closed");
        expect(status(tables, "t1")).toBe("done");
        expect(fake.rpcCalls).toEqual([]);
    });

    it("does not move a Task when its PR merges outside the Base branch", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", API, { pr_number: 2, pr_state: "open" });

        const result = await syncMergedPullRequest(
            fake.client,
            payload(API, { base: "main", head: "feature/TASK-1", number: 2 }),
            log
        );

        expect(result).toMatchObject({ reason: "wrong_base", skipped: true });
        expect(status(tables, "t1")).toBe("review");
        expect(link(tables, "t1", API)?.pr_state).toBe("open");
    });

    it("ignores branch-only Git links when deciding the merge", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 1, pr_state: "open" });
        addLink(tables, "t1", API, { branch_name: "feature/TASK-1-api" });

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/TASK-1-ui", number: 1 }),
            log
        );

        expect(status(tables, "t1")).toBe("done");
    });

    it("auto-links a second Repository", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 5, pr_state: "open" });

        await syncOpenedPullRequest(
            fake.client,
            payload(API, { head: "feature/TASK-1-api", number: 9 }, "opened"),
            log
        );

        expect(link(tables, "t1", API)).toMatchObject({
            branch_name: "feature/TASK-1-api",
            pr_number: 9,
            pr_state: "open",
            pr_url: "https://github.com/acme/api/pull/9",
        });
        expect(link(tables, "t1", WEB)).toMatchObject({ pr_number: 5 });
    });

    it("auto-links on merge and moves the Task when that completes the set", async () => {
        addTask(tables, "t1", "TASK-1");

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/TASK-1-ui", number: 3 }),
            log
        );

        expect(link(tables, "t1", WEB)).toMatchObject({
            branch_name: "feature/TASK-1-ui",
            pr_number: 3,
            pr_state: "merged",
        });
        expect(status(tables, "t1")).toBe("done");
    });

    // TASK-189: PR #528 moved EPIC-191 and TASK-232, named in its body only.
    it("links but does not move Tasks the PR only mentions in its body", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addTask(tables, "t3", "TASK-3");

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, {
                body: "Follows TASK-2 for context.\n\nCloses TASK-3",
                head: "feature/TASK-1-ui",
                number: 3,
                title: "TASK-1: UI",
            }),
            log
        );

        expect(status(tables, "t1")).toBe("done");
        expect(link(tables, "t2", WEB)).toMatchObject({
            pr_number: 3,
            pr_state: "merged",
        });
        expect(status(tables, "t2")).toBe("review");
        expect(status(tables, "t3")).toBe("done");
    });

    it("never moves an Epic with its PR", async () => {
        addTask(tables, "e1", "EPIC-1");
        tables.tasks[0].task_type = "epic";

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/EPIC-1", number: 3 }),
            log
        );

        expect(link(tables, "e1", WEB)).toMatchObject({ pr_state: "merged" });
        expect(status(tables, "e1")).toBe("review");
    });

    it("resolves the Repository by GitHub repo id, not full name", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 1, pr_state: "open" });

        const renamed = payload(WEB, { head: "feature/TASK-1", number: 1 });
        renamed.repository.full_name = "acme/web-renamed";

        await syncMergedPullRequest(fake.client, renamed, log);
        expect(status(tables, "t1")).toBe("done");

        const unknown = payload(WEB, { head: "feature/TASK-1", number: 1 });
        unknown.repository.id = 999;
        expect(
            await syncMergedPullRequest(fake.client, unknown, log)
        ).toMatchObject({ reason: "no_project", skipped: true });
    });
});

/** `create` webhook payload for a pushed branch. */
const created = (repo: typeof WEB, branchName: string) => ({
    ref: branchName,
    ref_type: "branch",
    repository: { full_name: repo.name, id: repo.github },
});

/** `pull_request` opened payload with a title and body. */
const opened = (
    repo: typeof WEB,
    pr: {
        body?: null | string;
        head: string;
        number: number;
        title: string;
    }
) => {
    const base = payload(repo, pr, "opened");
    return {
        ...base,
        pull_request: {
            ...base.pull_request,
            body: pr.body,
            title: pr.title,
        },
    };
};

describe("github-webhook auto-link by task key (#351)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const logs: Row[] = [];
    const log = (fields: Row) => logs.push(fields);

    const dismiss = (taskId: string, kind: "branch" | "pr", value: string) =>
        (tables.task_git_link_dismissals ??= []).push({
            id: `dismissal-${taskId}-${kind}-${value}`,
            kind,
            project_id: "project-1",
            repository_id: WEB.id,
            task_id: taskId,
            value,
        });

    beforeEach(() => {
        tables = seed();
        fake = createFakeSupabase(tables);
        logs.length = 0;
    });

    it("links a pushed branch TASK-1-login without a PR to TASK-1", async () => {
        addTask(tables, "t1", "TASK-1");

        const result = await syncCreatedBranch(
            fake.client,
            created(WEB, "TASK-1-login"),
            log
        );

        expect(result).toMatchObject({ skipped: false, taskId: "t1" });
        expect(link(tables, "t1", WEB)).toMatchObject({
            branch_name: "TASK-1-login",
            pr_number: null,
        });
        expect(tables.activity_log).toEqual([
            expect.objectContaining({
                metadata: {
                    auto_link: { key: "TASK-1" },
                    changes: [
                        { field: "branch", from: null, to: "TASK-1-login" },
                    ],
                    source: "github_webhook",
                },
                task_id: "t1",
                user_id: null,
            }),
        ]);

        // The PR opened from it later joins that Git link (bind).
        await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 4, title: "Login" }),
            log
        );
        expect(link(tables, "t1", WEB)).toMatchObject({
            branch_name: "TASK-1-login",
            pr_number: 4,
            pr_state: "open",
        });
    });

    it("ignores tags, branches without a key and already linked branches", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { branch_name: "TASK-1-login" });

        expect(
            await syncCreatedBranch(
                fake.client,
                { ...created(WEB, "TASK-1"), ref_type: "tag" },
                log
            )
        ).toMatchObject({ reason: "not_branch_create", skipped: true });
        expect(
            await syncCreatedBranch(fake.client, created(WEB, "main"), log)
        ).toMatchObject({ reason: "no_task", skipped: true });
        expect(
            await syncCreatedBranch(
                fake.client,
                created(WEB, "TASK-1-login"),
                log
            )
        ).toMatchObject({ reason: "already_linked", skipped: true });
        expect(tables.activity_log).toEqual([]);
    });

    it("links a PR titled TASK-1: Fix login from a branch without a key", async () => {
        addTask(tables, "t1", "TASK-1");

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, {
                head: "fix-login",
                number: 8,
                title: "TASK-1: Fix login",
            }),
            log
        );

        expect(result).toMatchObject({ skipped: false, taskId: "t1" });
        expect(link(tables, "t1", WEB)).toMatchObject({
            branch_name: "fix-login",
            pr_number: 8,
            pr_state: "open",
        });
        expect(tables.activity_log[0]?.metadata).toMatchObject({
            auto_link: { key: "TASK-1" },
        });
    });

    it("links one PR to every Task its title and body name", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addTask(tables, "t3", "TASK-3");
        addLink(tables, "t3", WEB, { pr_number: 2, pr_state: "open" });

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, {
                body: "Closes task-2 and TASK-3.",
                head: "shared-login",
                number: 8,
                title: "TASK-1: Fix login",
            }),
            log
        );

        expect(result).toMatchObject({
            skipped: false,
            taskIds: ["t1", "t2", "t3"],
        });
        expect(link(tables, "t1", WEB)).toMatchObject({ pr_number: 8 });
        expect(link(tables, "t2", WEB)).toMatchObject({ pr_number: 8 });
        // TASK-3 keeps its PR and gets PR #8 as a second Git link (ADR 0036).
        expect(links(tables, "t3", WEB).map((row) => row.pr_number)).toEqual([
            2, 8,
        ]);
    });

    it("moves every linked Task when the shared PR merges", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addLink(tables, "t1", WEB, { pr_number: 8, pr_state: "open" });
        addLink(tables, "t2", WEB, { pr_number: 8, pr_state: "open" });

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "shared-login", number: 8 }),
            log
        );

        expect(status(tables, "t1")).toBe("done");
        expect(status(tables, "t2")).toBe("done");
    });

    // BUG-178: LMS#308 merged, one of its three Tasks got `merged`, two kept `open`.
    it("updates every Task bound to the merged PR when one Task's write fails", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addTask(tables, "t3", "TASK-3");
        for (const taskId of ["t1", "t2", "t3"]) {
            addLink(tables, taskId, WEB, { pr_number: 8, pr_state: "open" });
        }
        fake = createFakeSupabase(tables, {
            failUpdate: (table, row) =>
                table === "task_git_links" && row.task_id === "t2",
        });

        const sync = syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "shared-login", number: 8 }),
            log
        );

        // Still a failed delivery, so a redelivery can finish TASK-2.
        await expect(sync).rejects.toBeDefined();
        expect(link(tables, "t1", WEB)?.pr_state).toBe("merged");
        expect(link(tables, "t2", WEB)?.pr_state).toBe("open");
        expect(link(tables, "t3", WEB)?.pr_state).toBe("merged");
        expect(status(tables, "t3")).toBe("done");
    });

    it("links the rest of a PR's Tasks when a redelivery follows a failed write (BUG-201)", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        let failing = true;
        fake = createFakeSupabase(tables, {
            failUpdate: (table, row) =>
                failing && table === "task_git_links" && row.task_id === "t2",
        });
        // The opened delivery was missed: neither Task is bound to PR 7.
        const base = payload(WEB, { head: "shared-login", number: 7 });
        const merged = {
            ...base,
            pull_request: { ...base.pull_request, title: "TASK-1 TASK-2" },
        };

        await expect(
            syncMergedPullRequest(fake.client, merged, log)
        ).rejects.toBeDefined();
        expect(link(tables, "t1", WEB)?.pr_state).toBe("merged");
        expect(link(tables, "t2", WEB)).toBeUndefined();

        failing = false;
        const redelivery = await syncMergedPullRequest(
            fake.client,
            merged,
            log
        );

        expect(redelivery).toMatchObject({ skipped: false, taskIds: ["t2"] });
        expect(link(tables, "t2", WEB)).toMatchObject({
            pr_number: 7,
            pr_state: "merged",
        });
        expect(status(tables, "t2")).toBe("done");
    });

    it("closes only the Tasks bound to the PR, not others its title names", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addLink(tables, "t1", WEB, { pr_number: 7, pr_state: "open" });
        const base = payload(WEB, {
            head: "shared-login",
            merged: false,
            number: 7,
        });

        const result = await syncClosedPullRequest(
            fake.client,
            {
                ...base,
                pull_request: { ...base.pull_request, title: "TASK-1 TASK-2" },
            },
            log
        );

        expect(result).toMatchObject({ skipped: false, taskIds: ["t1"] });
        expect(link(tables, "t1", WEB)?.pr_state).toBe("closed");
        expect(link(tables, "t2", WEB)).toBeUndefined();
    });

    it("logs every Task whose write failed, not just the first", async () => {
        addTask(tables, "t1", "TASK-1");
        addTask(tables, "t2", "TASK-2");
        addTask(tables, "t3", "TASK-3");
        for (const taskId of ["t1", "t2", "t3"]) {
            addLink(tables, taskId, WEB, { pr_number: 8, pr_state: "open" });
        }
        fake = createFakeSupabase(tables, {
            failUpdate: (table, row) =>
                table === "task_git_links" && row.task_id !== "t2",
        });

        await expect(
            syncMergedPullRequest(
                fake.client,
                payload(WEB, { head: "shared-login", number: 8 }),
                log
            )
        ).rejects.toBeDefined();

        expect(
            logs
                .filter((entry) => entry.reason === "task_sync_failed")
                .map((entry) => entry.taskId)
        ).toEqual(["t1", "t3"]);
    });

    it("reports a state-only replay of an already merged link as already synced", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { pr_number: 8, pr_state: "merged" });

        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "shared-login", number: 8 }),
            log,
            { stateOnly: true }
        );

        expect(result).toMatchObject({
            reason: "already_synced",
            skipped: true,
        });
    });

    it("does not relink a PR after a manual unlink", async () => {
        addTask(tables, "t1", "TASK-1");
        // The person unlinked PR #8 (the DB trigger remembered it).
        dismiss("t1", "pr", "8");

        const event = opened(WEB, {
            head: "feature/TASK-1-login",
            number: 8,
            title: "TASK-1: Fix login",
        });
        const result = await syncOpenedPullRequest(fake.client, event, log);

        expect(result).toMatchObject({ reason: "dismissed", skipped: true });
        expect(link(tables, "t1", WEB)).toBeUndefined();

        // Neither does its merge.
        expect(
            await syncMergedPullRequest(
                fake.client,
                payload(WEB, { head: "feature/TASK-1-login", number: 8 }),
                log
            )
        ).toMatchObject({ reason: "dismissed", skipped: true });
        expect(link(tables, "t1", WEB)).toBeUndefined();
        expect(status(tables, "t1")).toBe("review");
        expect(tables.activity_log).toEqual([]);
    });

    it("does not bind a dismissed PR to a still-linked branch", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { branch_name: "feature/TASK-1-login" });
        dismiss("t1", "pr", "8");

        expect(
            await syncOpenedPullRequest(
                fake.client,
                opened(WEB, {
                    head: "feature/TASK-1-login",
                    number: 8,
                    title: "Login",
                }),
                log
            )
        ).toMatchObject({ reason: "dismissed", skipped: true });
        expect(link(tables, "t1", WEB)).toMatchObject({ pr_number: null });
    });

    it("does not relink a branch after a manual unlink", async () => {
        addTask(tables, "t1", "TASK-1");
        dismiss("t1", "branch", "TASK-1-login");

        expect(
            await syncCreatedBranch(
                fake.client,
                created(WEB, "TASK-1-login"),
                log
            )
        ).toMatchObject({ reason: "dismissed", skipped: true });
        expect(link(tables, "t1", WEB)).toBeUndefined();
    });

    it("adds a pushed branch next to an existing Git link", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, { branch_name: "feature/TASK-1-old" });

        expect(
            await syncCreatedBranch(
                fake.client,
                created(WEB, "TASK-1-new"),
                log
            )
        ).toMatchObject({ skipped: false, taskId: "t1" });
        expect(links(tables, "t1", WEB).map((row) => row.branch_name)).toEqual([
            "feature/TASK-1-old",
            "TASK-1-new",
        ]);
    });

    it("limits a run to one Repository when asked (backfill)", async () => {
        addTask(tables, "t1", "TASK-1");
        // Another Team links the same GitHub repository.
        tables.project_repositories.push({
            github_repo_id: WEB.github,
            id: "repo-web-other",
            project_id: "project-2",
        });

        await syncCreatedBranch(
            fake.client,
            created(WEB, "TASK-1-login"),
            log,
            {
                scope: await backfillScope(
                    fake.client,
                    { id: "repo-web-other", project_id: "project-2" },
                    [{ id: WEB.id, project_id: "project-1" }]
                ),
            }
        );

        expect(link(tables, "t1", WEB)).toBeUndefined();
    });
});

describe("github-webhook several Git links in one Repository (#352)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const logs: Row[] = [];
    const log = (fields: Row) => logs.push(fields);

    beforeEach(() => {
        tables = seed();
        fake = createFakeSupabase(tables);
        logs.length = 0;
    });

    it("keeps two PRs of one Task in one Repository and moves when both merge", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, {
            branch_name: "feature/TASK-1-login",
            pr_number: 5,
            pr_state: "open",
        });

        // A hotfix PR from another branch names the same Task.
        expect(
            await syncOpenedPullRequest(
                fake.client,
                opened(WEB, {
                    head: "hotfix/TASK-1-crash",
                    number: 6,
                    title: "Hotfix",
                }),
                log
            )
        ).toMatchObject({ skipped: false, taskId: "t1" });

        expect(
            links(tables, "t1", WEB).map((row) => [
                row.branch_name,
                row.pr_number,
                row.pr_state,
            ])
        ).toEqual([
            ["feature/TASK-1-login", 5, "open"],
            ["hotfix/TASK-1-crash", 6, "open"],
        ]);

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "hotfix/TASK-1-crash", number: 6 }),
            log
        );
        // #5 is still open: the merge set waits for it.
        expect(status(tables, "t1")).toBe("review");
        expect(fake.rpcCalls).toEqual([]);

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature/TASK-1-login", number: 5 }),
            log
        );
        expect(status(tables, "t1")).toBe("done");
        expect(links(tables, "t1", WEB).map((row) => row.pr_state)).toEqual([
            "merged",
            "merged",
        ]);
    });

    it("never duplicates a Git link when the same PR event repeats", async () => {
        addTask(tables, "t1", "TASK-1");
        const event = opened(WEB, {
            head: "fix-login",
            number: 8,
            title: "TASK-1: Fix login",
        });

        await syncOpenedPullRequest(fake.client, event, log);
        expect(
            await syncOpenedPullRequest(fake.client, event, log)
        ).toMatchObject({ reason: "already_open", skipped: true });
        await syncClosedPullRequest(
            fake.client,
            payload(WEB, { head: "fix-login", merged: false, number: 8 }),
            log
        );
        await syncClosedPullRequest(
            fake.client,
            payload(WEB, { head: "fix-login", merged: false, number: 8 }),
            log
        );

        expect(links(tables, "t1", WEB)).toEqual([
            expect.objectContaining({ pr_number: 8, pr_state: "closed" }),
        ]);
    });

    it("adds a second PR opened from an already linked branch", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, {
            branch_name: "feature/TASK-1-login",
            pr_number: 5,
            pr_state: "closed",
        });

        await syncOpenedPullRequest(
            fake.client,
            opened(WEB, {
                head: "feature/TASK-1-login",
                number: 7,
                title: "Login, take two",
            }),
            log
        );

        expect(
            links(tables, "t1", WEB).map((row) => [row.pr_number, row.pr_state])
        ).toEqual([
            [5, "closed"],
            [7, "open"],
        ]);
    });

    it("joins a PR to the branch-only Git link with its head", async () => {
        addTask(tables, "t1", "TASK-1");
        addLink(tables, "t1", WEB, {
            branch_name: "feature/TASK-1-a",
            pr_number: 5,
            pr_state: "open",
        });
        addLink(tables, "t1", WEB, { branch_name: "feature/TASK-1-b" });

        await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "feature/TASK-1-b", number: 6, title: "B" }),
            log
        );

        expect(
            links(tables, "t1", WEB).map((row) => [
                row.branch_name,
                row.pr_number,
            ])
        ).toEqual([
            ["feature/TASK-1-a", 5],
            ["feature/TASK-1-b", 6],
        ]);
    });

    it("does not add the same pushed branch twice", async () => {
        addTask(tables, "t1", "TASK-1");

        await syncCreatedBranch(fake.client, created(WEB, "TASK-1-x"), log);
        expect(
            await syncCreatedBranch(fake.client, created(WEB, "TASK-1-x"), log)
        ).toMatchObject({ reason: "already_linked", skipped: true });
        expect(links(tables, "t1", WEB)).toHaveLength(1);
    });
});

describe("github-webhook candidate Tasks past the row cap (BUG-201)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const log = ignoreLog;

    /** `count` Tasks whose ids sort between `task-0000` and `task-9999`. */
    const addFillerTasks = (count: number) => {
        for (let index = 1; index <= count; index++) {
            const id = `task-${String(index).padStart(4, "0")}`;
            addTask(tables, id, `FILL-${index}`);
        }
    };

    beforeEach(() => {
        tables = seed();
        fake = createFakeSupabase(tables);
    });

    it("moves the Task bound to the PR on page 2, not only a Task on page 1 with the same branch", async () => {
        // This Task holds the PR's branch without a PR and sorts first.
        addTask(tables, "task-0000", "TASK-1");
        addLink(tables, "task-0000", WEB, { branch_name: "feature-login" });
        addFillerTasks(1000);
        addTask(tables, "task-9999", "TASK-2");
        addLink(tables, "task-9999", WEB, {
            branch_name: "feature-login",
            pr_number: 7,
            pr_state: "open",
        });

        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature-login", number: 7 }),
            log
        );

        expect(result).toMatchObject({
            skipped: false,
            taskIds: ["task-9999", "task-0000"],
        });
        expect(status(tables, "task-9999")).toBe("done");
        expect(link(tables, "task-9999", WEB)?.pr_state).toBe("merged");
        // The PR's Repository holds it, so its head branch's Git link takes
        // it too (bind, ADR 0036), as an opened delivery would have done.
        expect(link(tables, "task-0000", WEB)).toMatchObject({
            pr_number: 7,
            pr_state: "merged",
        });
    });

    it("finds the bound Task when the server caps a response below the page size", async () => {
        // PostgREST `max_rows` set to 500: every page comes back short.
        fake = createFakeSupabase(tables, { maxRows: 500 });
        addFillerTasks(600);
        addTask(tables, "task-9999", "TASK-2");
        addLink(tables, "task-9999", WEB, { pr_number: 7, pr_state: "open" });

        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "feature-login", number: 7 }),
            log
        );

        expect(result).toMatchObject({
            skipped: false,
            taskIds: ["task-9999"],
        });
        expect(status(tables, "task-9999")).toBe("done");
    });

    it("keeps a dismissal on page 2 from relinking the PR", async () => {
        addTask(tables, "t1", "TASK-1");
        tables.task_git_link_dismissals = [
            ...Array.from({ length: 1000 }, (_, index) => ({
                id: `dismissal-${String(index).padStart(4, "0")}`,
                kind: "branch",
                project_id: "project-1",
                repository_id: WEB.id,
                task_id: "other",
                value: `old-${index}`,
            })),
            {
                id: "dismissal-9999",
                kind: "pr",
                project_id: "project-1",
                repository_id: WEB.id,
                task_id: "t1",
                value: "7",
            },
        ];

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "fix", number: 7, title: "TASK-1: Fix" }),
            log
        );

        expect(result).toMatchObject({ reason: "dismissed", skipped: true });
        expect(link(tables, "t1", WEB)).toBeUndefined();
    });
});

describe("github-webhook PR bound in another Team's Repository (BUG-201)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const log = ignoreLog;
    /** Team 2's Repository for the same GitHub repository as WEB. */
    const WEB_TEAM_2 = { id: "repo-web-team-2", project_id: "project-2" };

    beforeEach(() => {
        tables = seed();
        tables.project_repositories.push({
            github_repo_id: WEB.github,
            ...WEB_TEAM_2,
        });
        tables.board_repositories.push({
            base_branch: "main",
            board_id: "board-1",
            repository_id: WEB_TEAM_2.id,
        });
        fake = createFakeSupabase(tables);

        // Team 1 (its Repository comes first): TASK-1, named by the head
        // branch, no Git link.
        addTask(tables, "team-1-task", "TASK-1");
        // Team 2: its own TASK-1, bound to PR 7.
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id: "team-2-task",
            parent_id: null,
            position: 0,
            project_id: "project-2",
            status: "review",
            task_key: "TASK-1",
        });
        tables.task_git_links.push({
            branch_name: "TASK-1-login",
            id: "team-2-link",
            pr_number: 7,
            pr_state: "open",
            pr_url: null,
            project_id: "project-2",
            repository_id: WEB_TEAM_2.id,
            task_id: "team-2-task",
        });
    });

    const teamTwoLink = () =>
        tables.task_git_links.find((row) => row.id === "team-2-link");

    it("merges into the Task bound to the PR, not the first Team's key match", async () => {
        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", number: 7 }),
            log
        );

        expect(result).toMatchObject({
            skipped: false,
            taskIds: ["team-2-task"],
        });
        expect(status(tables, "team-2-task")).toBe("done");
        expect(teamTwoLink()?.pr_state).toBe("merged");
        expect(status(tables, "team-1-task")).toBe("review");
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("closes and reopens only the Task bound to the PR", async () => {
        await syncClosedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", merged: false, number: 7 }),
            log
        );

        expect(teamTwoLink()?.pr_state).toBe("closed");
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();

        await syncReopenedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", number: 7 }, "reopened"),
            log
        );

        expect(teamTwoLink()?.pr_state).toBe("open");
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("does not link by task key in a backfill when another Team's Repository holds the PR", async () => {
        // Team 1's drawer refresh replays opened PR 7 in its Repository only.
        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log,
            {
                scope: await backfillScope(fake.client, TEAM_1_WEB, [
                    WEB_TEAM_2,
                ]),
            }
        );

        expect(result).toMatchObject({ skipped: true });
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("does not bind the PR to a branch held here in a backfill when another Team's Repository holds the PR", async () => {
        addLink(tables, "team-1-task", WEB, { branch_name: "TASK-1-login" });

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log,
            {
                scope: await backfillScope(fake.client, TEAM_1_WEB, [
                    WEB_TEAM_2,
                ]),
            }
        );

        expect(result).toMatchObject({
            reason: "bound_elsewhere",
            skipped: true,
        });
        expect(link(tables, "team-1-task", WEB)?.pr_number).toBeNull();
    });

    it("does not link by task key in a backfill when only an archived Task elsewhere holds the PR", async () => {
        tables.tasks.find((task) => task.id === "team-2-task")!.archived_at =
            "2026-12-01";

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log,
            {
                scope: await backfillScope(fake.client, TEAM_1_WEB, [
                    WEB_TEAM_2,
                ]),
            }
        );

        expect(result).toMatchObject({
            reason: "bound_elsewhere",
            skipped: true,
        });
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("leaves a PR bound only to an archived Task to that Task's Repository", async () => {
        tables.tasks.find((task) => task.id === "team-2-task")!.archived_at =
            "2026-12-01";

        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", number: 7 }),
            log
        );

        expect(result).toMatchObject({
            reason: "archived_task",
            skipped: true,
        });
        // Nothing is applied to the archived Task, nor to Team 1's key match.
        expect(teamTwoLink()?.pr_state).toBe("open");
        expect(status(tables, "team-2-task")).toBe("review");
        expect(status(tables, "team-1-task")).toBe("review");
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("still links the other Tasks a PR names in the Repository where an archived Task holds it", async () => {
        tables.tasks.find((task) => task.id === "team-2-task")!.archived_at =
            "2026-12-01";
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id: "team-2-task-2",
            parent_id: null,
            position: 0,
            project_id: "project-2",
            status: "review",
            task_key: "TASK-2",
        });

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, {
                head: "TASK-1-login",
                number: 7,
                title: "TASK-2: Login",
            }),
            log
        );

        expect(result).toMatchObject({
            skipped: false,
            taskIds: ["team-2-task-2"],
        });
        expect(
            tables.task_git_links.find((row) => row.task_id === "team-2-task-2")
        ).toMatchObject({ pr_number: 7, repository_id: WEB_TEAM_2.id });
        expect(link(tables, "team-1-task", WEB)).toBeUndefined();
    });

    it("still links by task key when no Repository holds the PR or its branch", async () => {
        const result = await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-signup", number: 8 }),
            log
        );

        expect(result).toMatchObject({ taskIds: ["team-1-task"] });
        expect(link(tables, "team-1-task", WEB)?.pr_number).toBe(8);
    });
});

describe("github-webhook head branch held in another Team's Repository (BUG-201)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const log = ignoreLog;
    /** Team B's Repository for the same GitHub repository as WEB. */
    const WEB_TEAM_B = { id: "repo-web-team-b", project_id: "project-b" };

    beforeEach(() => {
        tables = seed();
        tables.project_repositories.push({
            github_repo_id: WEB.github,
            ...WEB_TEAM_B,
        });
        tables.board_repositories.push({
            base_branch: "main",
            board_id: "board-1",
            repository_id: WEB_TEAM_B.id,
        });
        fake = createFakeSupabase(tables);

        // Team A (its Repository comes first): TASK-1 by key only.
        addTask(tables, "team-a-task", "TASK-1");
        // Team B: its own TASK-1 holds branch TASK-1-login, no PR yet.
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id: "team-b-task",
            parent_id: null,
            position: 0,
            project_id: "project-b",
            status: "review",
            task_key: "TASK-1",
        });
        tables.task_git_links.push({
            branch_name: "TASK-1-login",
            id: "team-b-link",
            pr_number: null,
            pr_state: null,
            pr_url: null,
            project_id: "project-b",
            repository_id: WEB_TEAM_B.id,
            task_id: "team-b-task",
        });
    });

    const teamBLink = () =>
        tables.task_git_links.find((row) => row.id === "team-b-link");

    it("gives the PR to the Task holding its head branch, then merges only that Task", async () => {
        const openedResult = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log
        );

        expect(openedResult).toMatchObject({
            skipped: false,
            taskIds: ["team-b-task"],
        });
        expect(teamBLink()).toMatchObject({ pr_number: 7, pr_state: "open" });
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();

        await syncMergedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", number: 7 }),
            log
        );

        expect(status(tables, "team-b-task")).toBe("done");
        expect(teamBLink()?.pr_state).toBe("merged");
        expect(status(tables, "team-a-task")).toBe("review");
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();
    });

    it("closes a PR no Repository holds into the Task holding its head branch", async () => {
        await syncClosedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", merged: false, number: 7 }),
            log
        );

        expect(teamBLink()).toMatchObject({ pr_number: 7, pr_state: "closed" });
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();
    });

    it("leaves a pushed branch to the Team whose Task already holds it", async () => {
        const result = await syncCreatedBranch(
            fake.client,
            created(WEB, "TASK-1-login"),
            log
        );

        expect(result).toMatchObject({
            reason: "already_linked",
            skipped: true,
        });
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();
    });

    it("does not link by task key in a backfill when another Team's Repository holds the head branch", async () => {
        // Team A's drawer refresh replays opened PR 7 in its Repository only.
        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log,
            {
                scope: await backfillScope(fake.client, TEAM_1_WEB, [
                    WEB_TEAM_B,
                ]),
            }
        );

        expect(result).toMatchObject({
            reason: "bound_elsewhere",
            skipped: true,
        });
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();
    });

    it("does not link a pushed branch by task key in a backfill when another Team's Repository holds it", async () => {
        const result = await syncCreatedBranch(
            fake.client,
            created(WEB, "TASK-1-login"),
            log,
            {
                scope: await backfillScope(fake.client, TEAM_1_WEB, [
                    WEB_TEAM_B,
                ]),
            }
        );

        expect(result).toMatchObject({
            reason: "bound_elsewhere",
            skipped: true,
        });
        expect(link(tables, "team-a-task", WEB)).toBeUndefined();
    });
});

describe("github-webhook reads across Teams' Repositories (BUG-201)", () => {
    let tables: Tables;
    let fake: ReturnType<typeof createFakeSupabase>;
    const log = ignoreLog;
    /** Teams 2 and 3 link the same GitHub repository as WEB (Team 1). */
    const WEB_TEAM_2 = { id: "repo-web-team-2", project_id: "project-2" };
    const WEB_TEAM_3 = { id: "repo-web-team-3", project_id: "project-3" };

    /** Pages of a Repository's candidate Tasks (`loadCandidateTasks`). */
    const candidateReads = () =>
        fake.reads.filter(
            (read) =>
                read.table === "tasks" &&
                read.columns.includes("task_git_links (")
        );
    /** Reads asking which Repository holds the PR number or head branch. */
    const holdReads = () =>
        fake.reads.filter(
            (read) =>
                read.table === "task_git_links" &&
                read.columns.includes("branch_name")
        );

    const addTeamTask = (id: string, projectId: string, taskKey: string) =>
        tables.tasks.push({
            archived_at: null,
            board_id: "board-1",
            id,
            parent_id: null,
            position: 0,
            project_id: projectId,
            status: "review",
            task_key: taskKey,
        });

    beforeEach(() => {
        tables = seed();
        for (const repository of [WEB_TEAM_2, WEB_TEAM_3]) {
            tables.project_repositories.push({
                github_repo_id: WEB.github,
                ...repository,
            });
        }
        fake = createFakeSupabase(tables);
    });

    it("reads Repositories only until one matches a PR no Repository holds, after one hold query", async () => {
        addTask(tables, "team-1-task", "TASK-1");

        const result = await syncOpenedPullRequest(
            fake.client,
            opened(WEB, { head: "TASK-1-login", number: 7, title: "Login" }),
            log
        );

        expect(result).toMatchObject({ taskIds: ["team-1-task"] });
        expect(holdReads()).toHaveLength(1);
        // Team 1's Tasks: a page and the empty page that ends it.
        expect(candidateReads()).toHaveLength(2);
    });

    it("reads Repositories only until one matches a pushed branch no Repository holds", async () => {
        addTeamTask("team-2-task", WEB_TEAM_2.project_id, "TASK-1");

        const result = await syncCreatedBranch(
            fake.client,
            created(WEB, "TASK-1-login"),
            log
        );

        expect(result).toMatchObject({ taskIds: ["team-2-task"] });
        expect(holdReads()).toHaveLength(1);
        // Team 1's Tasks (none), then Team 2's: Team 3's are never read.
        expect(candidateReads()).toHaveLength(3);
    });

    it("reads only the Tasks of the Repository holding the PR", async () => {
        addTask(tables, "team-1-task", "TASK-1");
        addTeamTask("team-3-task", WEB_TEAM_3.project_id, "TASK-1");
        tables.task_git_links.push({
            branch_name: "TASK-1-login",
            id: "team-3-link",
            pr_number: 7,
            pr_state: "open",
            pr_url: null,
            project_id: WEB_TEAM_3.project_id,
            repository_id: WEB_TEAM_3.id,
            task_id: "team-3-task",
        });

        const result = await syncClosedPullRequest(
            fake.client,
            payload(WEB, { head: "TASK-1-login", merged: false, number: 7 }),
            log
        );

        expect(result).toMatchObject({ taskIds: ["team-3-task"] });
        expect(holdReads()).toHaveLength(1);
        expect(candidateReads()).toHaveLength(2);
    });

    it("asks no hold query when only one Repository links the GitHub repository", async () => {
        addTask(tables, "t1", "TASK-1");

        await syncOpenedPullRequest(
            fake.client,
            opened(API, { head: "TASK-1-login", number: 7, title: "Login" }),
            log
        );

        expect(holdReads()).toEqual([]);
        expect(candidateReads()).toHaveLength(2);
    });
});
