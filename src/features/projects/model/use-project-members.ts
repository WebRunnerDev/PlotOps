import { useTeamMembers } from "@/features/teams";

import { useProject } from "./use-projects";

/**
 * Members of the Project's Team. Read from the Team's own members query
 * (`teamKeys.members`), so a change in Team settings shows here too: a
 * Project has no members of its own.
 */
export function useProjectMembers(projectId: string) {
    const { data: project } = useProject(projectId);
    return useTeamMembers(project?.team_id ?? "");
}
