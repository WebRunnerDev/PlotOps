import { createClient } from "@supabase/supabase-js";

import type { DatabaseClient } from "../_shared/database-client.ts";
import type { Database } from "../_shared/database.types.ts";
import type { RepositoryReference } from "./git-links.ts";

/** One Team with its Project, Development Board and Repository. */
export type LocalTeam = {
    boardId: string;
    projectId: string;
    repository: RepositoryReference;
    teamId: string;
};

/**
 * Integration tests run against a real local Supabase (PostgREST +
 * Postgres), never the fake. `npm run test:integration` reads its URL and
 * service-role key from the environment:
 *
 *     eval "$(npx supabase status -o env)"
 *     SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY \
 *         npm run test:integration
 *
 * Every fixture makes its own user, Teams, Projects and a GitHub repository
 * id no real Repository uses, and `cleanup` deletes them: the tests run on a
 * stack that may hold someone's dev data, and never reset it.
 */
export function createLocalClient(fetchImpl?: typeof fetch): DatabaseClient {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error(
            "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to a local Supabase (see local-supabase.test-helper.ts)"
        );
    }
    return createClient<Database>(url, key, {
        auth: { autoRefreshToken: false, persistSession: false },
        ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
    });
}

/**
 * A user owning `teamCount` Teams (at most 3, the per-user cap), each with
 * a Project whose Development Board has Base branch `main`, all linked to
 * one GitHub repository id. Teams come back in the order their
 * Repositories were created.
 */
export async function createLocalFixture(
    supabase: DatabaseClient,
    teamCount: number
): Promise<{
    cleanup: () => Promise<void>;
    githubRepoId: number;
    teams: LocalTeam[];
}> {
    const tag = crypto.randomUUID().slice(0, 8);
    const githubRepoId = 900_000_000_000 + Math.floor(Math.random() * 1e9);
    const { data: created, error: userError } =
        await supabase.auth.admin.createUser({
            email: `bug201-${tag}@example.test`,
            email_confirm: true,
            password: `Aa1-${crypto.randomUUID()}`,
        });
    if (userError) throw userError;
    const userId = created.user.id;
    const projectIds: string[] = [];

    const cleanup = async () => {
        if (projectIds.length > 0) {
            const { error } = await supabase
                .from("projects")
                .delete()
                .in("id", projectIds);
            if (error) throw error;
        }
        // Cascades to the user's Teams.
        const { error } = await supabase.auth.admin.deleteUser(userId);
        if (error) throw error;
    };

    try {
        const teams: LocalTeam[] = [];
        for (let index = 0; index < teamCount; index++) {
            const team = await must(
                supabase
                    .from("teams")
                    .insert({
                        name: `BUG-201 ${tag} ${index}`,
                        owner_id: userId,
                    })
                    .select("id")
                    .single()
            );
            const project = await must(
                supabase
                    .from("projects")
                    .insert({
                        name: `BUG-201 ${tag} ${index}`,
                        slug: `bug201-${tag}-${index}`,
                        team_id: team.id,
                    })
                    .select("id")
                    .single()
            );
            projectIds.push(project.id);
            const repository = await must(
                supabase
                    .from("project_repositories")
                    .insert({
                        github_full_name: `acme/bug201-${tag}`,
                        github_html_url: `https://github.com/acme/bug201-${tag}`,
                        github_repo_id: githubRepoId,
                        project_id: project.id,
                        team_id: team.id,
                    })
                    .select("id, project_id")
                    .single()
            );
            // The Project's default Board becomes a Development Board, which
            // links it to the Repository with Base branch `main`.
            const board = await must(
                supabase
                    .from("boards")
                    .update({ is_development: true })
                    .eq("project_id", project.id)
                    .select("id")
                    .single()
            );
            teams.push({
                boardId: board.id,
                projectId: project.id,
                repository,
                teamId: team.id,
            });
        }
        return { cleanup, githubRepoId, teams };
    } catch (error) {
        await cleanup();
        throw error;
    }
}

/**
 * Add Tasks to `team`'s Board in column `todo`, with ids given here so a test
 * knows every one without reading them back. The DB numbers their keys
 * TASK-1, TASK-2, … in insert order.
 */
export async function insertTasks(
    supabase: DatabaseClient,
    team: LocalTeam,
    count: number
): Promise<string[]> {
    const ids = Array.from({ length: count }, () => crypto.randomUUID());
    for (let start = 0; start < ids.length; start += 500) {
        const { error } = await supabase.from("tasks").insert(
            ids.slice(start, start + 500).map((id) => ({
                board_id: team.boardId,
                id,
                project_id: team.projectId,
                status: "todo",
                title: `Task ${id.slice(0, 8)}`,
            }))
        );
        if (error) throw error;
    }
    return ids;
}

async function must<Row>(
    query: PromiseLike<{ data: null | Row; error: unknown }>
): Promise<Row> {
    const { data, error } = await query;
    if (error) throw error;
    if (data === null) throw new Error("No row returned");
    return data;
}
