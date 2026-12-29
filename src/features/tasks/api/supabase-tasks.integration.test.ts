import { createClient } from "@supabase/supabase-js";

import { supabaseTasksProvider } from "@/features/tasks/api/supabase-tasks";
import { type Database, supabase } from "@/shared/api/supabase";

import { describeTasksProviderContract } from "./tasks-provider.contract.test-helper";

/**
 * Runs with `npm run test:integration` against a local Supabase; the env is
 * described in `supabase/functions/github-webhook/local-supabase.test-helper.ts`
 * (its fixtures are typed for Edge Functions, so this file makes its own). The
 * service role only creates and deletes the user and links a Repository: the rest is written as that
 * user through the app's own client, as in prod.
 */
describeTasksProviderContract("local Supabase", async () => {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceRoleKey) throw new Error("Set SUPABASE_SERVICE_ROLE_KEY");
    const admin = createClient<Database>(
        import.meta.env.VITE_SUPABASE_URL,
        serviceRoleKey,
        { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const tag = crypto.randomUUID().slice(0, 8);
    const email = `contract-${tag}@example.test`;
    const { data: created, error: userError } =
        await admin.auth.admin.createUser({ email, email_confirm: true });
    if (userError) throw userError;
    const actorId = created.user.id;
    const projectIds: string[] = [];

    const cleanup = async () => {
        if (projectIds.length > 0) {
            const { data, error } = await supabase
                .from("projects")
                .delete()
                .in("id", projectIds)
                .select("id");
            if (error) throw error;
            if (data.length !== projectIds.length) {
                throw new Error("Contract Projects were not all deleted");
            }
        }
        await supabase.auth.stopAutoRefresh();
        // Cascades to the user's Team.
        const { error } = await admin.auth.admin.deleteUser(actorId);
        if (error) throw error;
    };

    /** A Project with the Board every new Project gets. */
    async function createProject(teamId: string, slug: string) {
        const { data: project, error: projectError } = await supabase
            .from("projects")
            .insert({ name: slug, slug, team_id: teamId })
            .select("id")
            .single();
        if (projectError) throw projectError;
        projectIds.push(project.id);
        const { data: board, error: boardError } = await supabase
            .from("boards")
            .select("id")
            .eq("project_id", project.id)
            .single();
        if (boardError) throw boardError;
        return { boardId: board.id, projectId: project.id };
    }

    try {
        // A one-time link: password sign-in asks for a captcha.
        const { data: link, error: linkError } =
            await admin.auth.admin.generateLink({ email, type: "magiclink" });
        if (linkError) throw linkError;
        const { error: signInError } = await supabase.auth.verifyOtp({
            token_hash: link.properties.hashed_token,
            type: "magiclink",
        });
        if (signInError) throw signInError;

        const { data: team, error: teamError } = await supabase
            .from("teams")
            .insert({ name: `contract-${tag}`, owner_id: actorId })
            .select("id")
            .single();
        if (teamError) throw teamError;
        const main = await createProject(team.id, `contract-${tag}`);
        const otherProject = await createProject(
            team.id,
            `contract-${tag}-other`
        );

        const { data: secondBoard, error: secondBoardError } =
            await supabase.rpc("create_board_with_columns", {
                p_base_branch: "",
                p_is_development: false,
                p_name: "Contract second Board",
                p_project_id: main.projectId,
            });
        if (secondBoardError) throw secondBoardError;
        const { data: sprint, error: sprintError } = await supabase
            .from("sprints")
            .insert({
                board_id: main.boardId,
                name: "Contract Sprint",
                project_id: main.projectId,
                state: "draft",
            })
            .select("id")
            .single();
        if (sprintError) throw sprintError;
        const { data: label, error: labelError } = await supabase
            .from("labels")
            .insert({
                color: "blue",
                name: "Contract",
                project_id: main.projectId,
            })
            .select("id")
            .single();
        if (labelError) throw labelError;
        // The app links a Repository only after GitHub confirmed it; the
        // service role skips that check.
        const { data: repository, error: repositoryError } = await admin
            .from("project_repositories")
            .insert({
                github_full_name: `acme/contract-${tag}`,
                github_html_url: `https://github.com/acme/contract-${tag}`,
                github_repo_id:
                    900_000_000_000 + Math.floor(Math.random() * 1e9),
                project_id: main.projectId,
                team_id: team.id,
            })
            .select("id")
            .single();
        if (repositoryError) throw repositoryError;

        return {
            ...main,
            actorId,
            cleanup,
            fetchWatcherIds: async (taskId) => {
                const { data, error } = await supabase
                    .from("task_watchers")
                    .select("user_id")
                    .eq("task_id", taskId);
                if (error) throw error;
                return data.map((row) => row.user_id);
            },
            labelId: label.id,
            openSprintId: sprint.id,
            otherProject,
            provider: supabaseTasksProvider,
            repositoryId: repository.id,
            secondBoardId: secondBoard.id,
            unwatch: async (taskId) => {
                const { error } = await supabase
                    .from("task_watchers")
                    .delete()
                    .eq("task_id", taskId)
                    .eq("user_id", actorId);
                if (error) throw error;
            },
        };
    } catch (error) {
        await cleanup();
        throw error;
    }
});
