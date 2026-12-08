import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createWebhookHandler } from "./handler";
import {
    createLocalClient,
    createLocalFixture,
    insertTasks,
    type LocalTeam,
} from "./local-supabase.test-helper";

const secret = "integration-webhook-secret";

describe("github-webhook delivery against local Supabase", () => {
    const supabase = createLocalClient();
    const handler = createWebhookHandler({
        cors: { allowedOrigins: [], allowHeaders: "content-type" },
        createServiceClient: () => supabase,
        webhookSecret: secret,
    });
    let fixture: Awaited<ReturnType<typeof createLocalFixture>>;
    let team: LocalTeam;
    let taskId: string;

    /** A signed `pull_request` delivery for PR 5 from `TASK-1-login`. */
    const deliver = (action: string, merged?: boolean) => {
        const body = JSON.stringify({
            action,
            pull_request: {
                base: { ref: "main" },
                body: null,
                head: { ref: "TASK-1-login" },
                html_url: "https://github.com/acme/web/pull/5",
                merged,
                number: 5,
                state: action === "closed" ? "closed" : "open",
                title: "Login form",
            },
            repository: { full_name: "acme/web", id: fixture.githubRepoId },
        });
        const signature = createHmac("sha256", secret)
            .update(body)
            .digest("hex");
        return handler(
            new Request("https://edge.test/github-webhook", {
                body,
                headers: {
                    "X-GitHub-Delivery": crypto.randomUUID(),
                    "X-GitHub-Event": "pull_request",
                    "X-Hub-Signature-256": `sha256=${signature}`,
                },
                method: "POST",
            })
        );
    };

    beforeAll(async () => {
        fixture = await createLocalFixture(supabase, 1);
        [team] = fixture.teams;
        // The Project's first Task: TASK-1.
        [taskId] = await insertTasks(fixture.owner, team, 1);
    });

    afterAll(async () => {
        await fixture?.cleanup();
    });

    it("links an opened PR by task key, then moves the Task to Done when it merges", async () => {
        const opened = await deliver("opened");
        expect(opened.status).toBe(200);

        const merged = await deliver("closed", true);
        expect(merged.status).toBe(200);
        expect(await merged.json()).toMatchObject({
            skipped: false,
            taskIds: [taskId],
        });

        const { data: links, error: linksError } = await supabase
            .from("task_git_links")
            .select("branch_name, pr_number, pr_state, pr_url, repository_id")
            .eq("task_id", taskId);
        expect(linksError).toBeNull();
        expect(links).toEqual([
            {
                branch_name: "TASK-1-login",
                pr_number: 5,
                pr_state: "merged",
                pr_url: "https://github.com/acme/web/pull/5",
                repository_id: team.repository.id,
            },
        ]);

        const { data: task, error: taskError } = await supabase
            .from("tasks")
            .select("status, task_key")
            .eq("id", taskId)
            .single();
        expect(taskError).toBeNull();
        expect(task).toEqual({ status: "done", task_key: "TASK-1" });
    });
});
