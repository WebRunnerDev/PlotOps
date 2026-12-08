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
 * Postgres), never the fake. CI's stack is fresh: roles have only what
 * migrations grant (see `supabase/config.toml`, `auto_expose_new_tables`). `npm run test:integration` reads its URL and
 * keys from the environment:
 *
 *     eval "$(npx supabase status -o env)"
 *     SUPABASE_URL=$API_URL SUPABASE_ANON_KEY=$ANON_KEY \
 *         SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY npm run test:integration
 *
 * Every fixture makes its own user, Teams, Projects and a GitHub repository
 * id no real Repository uses, and `cleanup` deletes them: the tests run on a
 * stack that may hold someone's dev data, and never reset it. The user
 * writes what the app writes as a signed-in user (Teams, Projects, Boards,
 * Tasks): a fresh stack grants the service role only what the GitHub
 * functions need, as in prod.
 */
export function createLocalClient(fetchImpl?: typeof fetch): DatabaseClient {
    return createClient<Database>(
        requiredSetting("SUPABASE_URL"),
        requiredSetting("SUPABASE_SERVICE_ROLE_KEY"),
        {
            auth: { autoRefreshToken: false, persistSession: false },
            ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
        }
    );
}

/**
 * A user owning `teamCount` Teams (at most 3, the per-user cap), each with
 * a Project whose Development Board has Base branch `main`, all linked to
 * one GitHub repository id. `owner` is that user's signed-in client. Teams
 * come back in the order their Repositories were created.
 */
export async function createLocalFixture(
    supabase: DatabaseClient,
    teamCount: number
): Promise<{
    cleanup: () => Promise<void>;
    githubRepoId: number;
    owner: DatabaseClient;
    teams: LocalTeam[];
}> {
    const tag = crypto.randomUUID().slice(0, 8);
    const githubRepoId = 900_000_000_000 + Math.floor(Math.random() * 1e9);
    const email = `it-${tag}@example.test`;
    const { data: created, error: userError } =
        await supabase.auth.admin.createUser({
            email,
            email_confirm: true,
        });
    if (userError) throw userError;
    const userId = created.user.id;
    const owner = createClient<Database>(
        requiredSetting("SUPABASE_URL"),
        requiredSetting("SUPABASE_ANON_KEY"),
        { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const projectIds: string[] = [];

    const cleanup = async () => {
        if (projectIds.length > 0) {
            const { data, error } = await owner
                .from("projects")
                .delete()
                .in("id", projectIds)
                .select("id");
            if (error) throw error;
            if (data.length !== projectIds.length) {
                throw new Error("Fixture Projects were not all deleted");
            }
        }
        // Cascades to the user's Teams.
        const { error } = await supabase.auth.admin.deleteUser(userId);
        if (error) throw error;
    };

    try {
        // Signed in through a one-time link: password sign-in asks for a
        // captcha (`supabase/config.toml`).
        const { data: link, error: linkError } =
            await supabase.auth.admin.generateLink({
                email,
                type: "magiclink",
            });
        if (linkError) throw linkError;
        const { error: signInError } = await owner.auth.verifyOtp({
            token_hash: link.properties.hashed_token,
            type: "magiclink",
        });
        if (signInError) throw signInError;

        const teams: LocalTeam[] = [];
        for (let index = 0; index < teamCount; index++) {
            const team = await must(
                owner
                    .from("teams")
                    .insert({ name: `it-${tag}-${index}`, owner_id: userId })
                    .select("id")
                    .single()
            );
            const project = await must(
                owner
                    .from("projects")
                    .insert({
                        name: `it-${tag}-${index}`,
                        slug: `it-${tag}-${index}`,
                        team_id: team.id,
                    })
                    .select("id")
                    .single()
            );
            projectIds.push(project.id);
            // The app links a Repository only after GitHub confirmed it;
            // the service role skips that check.
            const repository = await must(
                supabase
                    .from("project_repositories")
                    .insert({
                        github_full_name: `acme/it-${tag}`,
                        github_html_url: `https://github.com/acme/it-${tag}`,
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
                owner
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
        return { cleanup, githubRepoId, owner, teams };
    } catch (error) {
        await cleanup();
        throw error;
    }
}

/**
 * Add Tasks to `team`'s Board in column `todo` as `owner` (the fixture's
 * user), with ids given here so a test knows every one without reading them
 * back. The DB numbers their keys TASK-1, TASK-2, … in insert order.
 */
export async function insertTasks(
    owner: DatabaseClient,
    team: LocalTeam,
    count: number
): Promise<string[]> {
    const ids = Array.from({ length: count }, () => crypto.randomUUID());
    for (let start = 0; start < ids.length; start += 500) {
        const { error } = await owner.from("tasks").insert(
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

function requiredSetting(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(
            `Set ${name} to a local Supabase (see local-supabase.test-helper.ts)`
        );
    }
    return value;
}
