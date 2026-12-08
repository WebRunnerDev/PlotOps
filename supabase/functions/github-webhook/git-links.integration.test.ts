import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { DatabaseClient } from "../_shared/database-client.ts";

import { findHolds, findRepositories, loadCandidateTasks } from "./git-links";
import {
    createLocalClient,
    createLocalFixture,
    insertTasks,
    type LocalTeam,
} from "./local-supabase.test-helper";
import { syncMergedPullRequest, syncOpenedPullRequest } from "./sync";

/** Past PostgREST's `max_rows` (1000 in `supabase/config.toml`). */
const TASK_COUNT = 1100;

const ignoreLog = () => {};

describe("git-links against local Supabase: candidate Tasks past max_rows", () => {
    const supabase = createLocalClient();
    let fixture: Awaited<ReturnType<typeof createLocalFixture>>;
    let team: LocalTeam;
    let taskIds: string[];

    beforeAll(async () => {
        fixture = await createLocalFixture(supabase, 1);
        [team] = fixture.teams;
        taskIds = await insertTasks(fixture.owner, team, TASK_COUNT);
        const { error } = await supabase
            .from("task_git_link_dismissals")
            .insert(
                taskIds.map((taskId, index) => ({
                    kind: "branch",
                    project_id: team.projectId,
                    repository_id: team.repository.id,
                    task_id: taskId,
                    value: `old-${index}`,
                }))
            );
        if (error) throw error;
    });

    afterAll(async () => {
        await fixture?.cleanup();
    });

    it("caps an unpaged read at max_rows (what the paging is for)", async () => {
        const { data, error } = await supabase
            .from("tasks")
            .select("id")
            .eq("project_id", team.projectId);

        expect(error).toBeNull();
        expect(data).toHaveLength(1000);
    });

    it("returns every Task and every dismissal", async () => {
        const tasks = await loadCandidateTasks(supabase, team.repository);

        expect(tasks.map((task) => task.id).toSorted()).toEqual(
            taskIds.toSorted()
        );
        expect(
            tasks.flatMap((task) => task.dismissed_branches ?? [])
        ).toHaveLength(TASK_COUNT);
    });

    it("loses no row when a Task read on page 1 is deleted before page 2", async () => {
        let pages = 0;
        let deletedId: string | undefined;
        // After the first page of Tasks arrives, delete its first Task: an
        // offset page 2 would then start one row late and skip a Task.
        const fetchImpl: typeof fetch = async (input, init) => {
            const response = await fetch(input, init);
            const url = String(input instanceof Request ? input.url : input);
            if (url.includes("/rest/v1/tasks?") && ++pages === 1) {
                const page = (await response.clone().json()) as {
                    id: string;
                }[];
                deletedId = page[0].id;
                await deleteTask(fixture.owner, deletedId);
            }
            return response;
        };

        const tasks = await loadCandidateTasks(
            createLocalClient(fetchImpl),
            team.repository
        );

        expect(deletedId).toBeDefined();
        expect(pages).toBeGreaterThan(1);
        const read = new Set(tasks.map((task) => task.id));
        expect(
            taskIds.filter((id) => id !== deletedId && !read.has(id))
        ).toEqual([]);
    });
});

describe("git-links against local Supabase: other Teams holding a PR or branch", () => {
    const supabase = createLocalClient();
    let fixture: Awaited<ReturnType<typeof createLocalFixture>>;
    let teamA: LocalTeam;
    let teamB: LocalTeam;
    let teamBTaskId: string;

    beforeAll(async () => {
        fixture = await createLocalFixture(supabase, 2);
        [teamA, teamB] = fixture.teams;
        [teamBTaskId] = await insertTasks(fixture.owner, teamB, 1);
    });

    afterAll(async () => {
        await fixture?.cleanup();
    });

    it("lists every Team's Repository of the GitHub repository", async () => {
        const repositories = await findRepositories(supabase, [
            fixture.githubRepoId,
        ]);

        expect(
            repositories.map((repository) => repository.id).toSorted()
        ).toEqual([teamA.repository.id, teamB.repository.id].toSorted());
    });

    it("finds a branch held elsewhere even when its name has filter syntax in it", async () => {
        const branch = 'feat/a,b.(c)"d';
        await insertLink(supabase, teamB, teamBTaskId, { branch_name: branch });

        const repositoryIds = [teamA.repository.id, teamB.repository.id];

        expect(
            await findHolds(supabase, repositoryIds, {
                headRef: branch,
                prNumber: 41,
            })
        ).toEqual(new Map([[teamB.repository.id, "branch"]]));
        expect(
            await findHolds(supabase, repositoryIds, {
                headRef: "feat/a",
                prNumber: 41,
            })
        ).toEqual(new Map());
    });

    it("counts a PR held only by an archived Task", async () => {
        const [archivedId] = await insertTasks(fixture.owner, teamB, 1);
        await insertLink(supabase, teamB, archivedId, {
            branch_name: "spike",
            pr_number: 42,
            pr_state: "open",
        });
        await archiveTask(fixture.owner, archivedId);

        expect(
            await findHolds(supabase, [teamB.repository.id], {
                headRef: "other",
                prNumber: 42,
            })
        ).toEqual(new Map([[teamB.repository.id, "pr"]]));
    });
});

describe("sync against local Supabase: precedence across Teams", () => {
    const supabase = createLocalClient();
    let fixture: Awaited<ReturnType<typeof createLocalFixture>>;
    let teamA: LocalTeam;
    let teamB: LocalTeam;
    let teamATaskId: string;
    let teamATask2Id: string;
    let teamBTaskId: string;

    const pullRequest = (
        action: string,
        pr: { head: string; merged?: boolean; number: number; title: string }
    ) => ({
        action,
        pull_request: {
            base: { ref: "main" },
            body: null,
            head: { ref: pr.head },
            html_url: `https://github.com/acme/web/pull/${pr.number}`,
            merged: pr.merged,
            number: pr.number,
            title: pr.title,
        },
        repository: { full_name: "acme/web", id: fixture.githubRepoId },
    });

    beforeAll(async () => {
        fixture = await createLocalFixture(supabase, 2);
        [teamA, teamB] = fixture.teams;
        // Each Project's first Task is its TASK-1.
        [teamATaskId] = await insertTasks(fixture.owner, teamA, 1);
        [teamBTaskId] = await insertTasks(fixture.owner, teamB, 1);
    });

    afterAll(async () => {
        await fixture?.cleanup();
    });

    it("gives a PR to the Team holding its head branch over a key match, and merges only there", async () => {
        await insertLink(supabase, teamB, teamBTaskId, {
            branch_name: "TASK-1-login",
        });

        await syncOpenedPullRequest(
            supabase,
            pullRequest("opened", {
                head: "TASK-1-login",
                number: 7,
                title: "Login",
            }),
            ignoreLog
        );
        await syncMergedPullRequest(
            supabase,
            pullRequest("closed", {
                head: "TASK-1-login",
                merged: true,
                number: 7,
                title: "Login",
            }),
            ignoreLog
        );

        expect(await gitLinks(supabase, teamBTaskId)).toEqual([
            { branch_name: "TASK-1-login", pr_number: 7, pr_state: "merged" },
        ]);
        expect(await taskStatus(supabase, teamBTaskId)).toBe("done");
        expect(await gitLinks(supabase, teamATaskId)).toEqual([]);
        expect(await taskStatus(supabase, teamATaskId)).toBe("todo");
    });

    it("keeps a PR held only by an archived Task from another Team's key match", async () => {
        // Both Projects' second Task is TASK-2; Team B's holds PR 8, archived.
        [teamATask2Id] = await insertTasks(fixture.owner, teamA, 1);
        const [archivedId] = await insertTasks(fixture.owner, teamB, 1);
        await insertLink(supabase, teamB, archivedId, {
            branch_name: "TASK-2-signup",
            pr_number: 8,
            pr_state: "open",
        });
        await archiveTask(fixture.owner, archivedId);

        const result = await syncMergedPullRequest(
            supabase,
            pullRequest("closed", {
                head: "TASK-2-signup",
                merged: true,
                number: 8,
                title: "Signup",
            }),
            ignoreLog
        );

        expect(result).toMatchObject({
            reason: "archived_task",
            skipped: true,
        });
        expect(await gitLinks(supabase, teamATask2Id)).toEqual([]);
        expect(await taskStatus(supabase, teamATask2Id)).toBe("todo");
        expect(await gitLinks(supabase, archivedId)).toEqual([
            { branch_name: "TASK-2-signup", pr_number: 8, pr_state: "open" },
        ]);
    });

    it("leaves a PR another Team holds out of a backfill of this Team", async () => {
        const result = await syncOpenedPullRequest(
            supabase,
            pullRequest("opened", {
                head: "TASK-2-signup",
                number: 8,
                title: "Signup",
            }),
            ignoreLog,
            {
                scope: {
                    candidates: await loadCandidateTasks(
                        supabase,
                        teamA.repository
                    ),
                    repository: teamA.repository,
                    siblings: [teamB.repository],
                },
            }
        );

        expect(result).toMatchObject({
            reason: "bound_elsewhere",
            skipped: true,
        });
        expect(await gitLinks(supabase, teamATask2Id)).toEqual([]);
    });
});

/** Archive as the app does: `owner` is the fixture's signed-in user. */
async function archiveTask(owner: DatabaseClient, taskId: string) {
    const { error } = await owner.rpc("archive_tasks", {
        p_task_ids: [taskId],
    });
    if (error) throw error;
}

async function deleteTask(owner: DatabaseClient, taskId: string) {
    await archiveTask(owner, taskId);
    const { error } = await owner.from("tasks").delete().eq("id", taskId);
    if (error) throw error;
}

async function gitLinks(supabase: DatabaseClient, taskId: string) {
    const { data, error } = await supabase
        .from("task_git_links")
        .select("branch_name, pr_number, pr_state")
        .eq("task_id", taskId)
        .order("created_at");
    if (error) throw error;
    return data;
}

async function insertLink(
    supabase: DatabaseClient,
    team: LocalTeam,
    taskId: string,
    link: { branch_name?: string; pr_number?: number; pr_state?: string }
) {
    const { error } = await supabase.from("task_git_links").insert({
        project_id: team.projectId,
        repository_id: team.repository.id,
        task_id: taskId,
        ...link,
    });
    if (error) throw error;
}

async function taskStatus(supabase: DatabaseClient, taskId: string) {
    const { data, error } = await supabase
        .from("tasks")
        .select("status")
        .eq("id", taskId)
        .single();
    if (error) throw error;
    return data.status;
}
