import type { ProjectMoveTarget } from "@/features/projects/lib/project-move";

import { supabase } from "@/shared/api/supabase";

/**
 * Teams the Owner may move the Project to, with what would refuse each move,
 * who would lose access and the slug the Project would take (`list_project_move_targets`, TASK-341). Only the
 * Owner of the Project's Team may ask.
 */
export async function fetchProjectMoveTargets(
    projectId: string
): Promise<ProjectMoveTarget[]> {
    const { data, error } = await supabase.rpc("list_project_move_targets", {
        p_project_id: projectId,
    });
    if (error) throw error;
    return (data ?? []).map((row) => ({
        leavingUserIds: row.leaving_user_ids ?? [],
        newSlug: row.new_slug,
        projectCount: row.project_count,
        takenRepositories: row.taken_repositories ?? [],
        teamId: row.team_id,
        teamName: row.team_name,
    }));
}

/**
 * Move the Project into another Team (`move_project_to_team`). Postgres checks
 * the rights and both refusals; the thrown error keeps its `hint`
 * (`team_projects_cap`, `project_move_repository_taken`,
 * `project_move_target_admin`).
 */
export async function moveProjectToTeam(
    projectId: string,
    targetTeamId: string
): Promise<void> {
    const { error } = await supabase.rpc("move_project_to_team", {
        p_project_id: projectId,
        p_target_team_id: targetTeamId,
    });
    if (error) throw error;
}
