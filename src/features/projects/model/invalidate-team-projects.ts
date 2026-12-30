import type { QueryClient } from "@tanstack/react-query";

import type { Project } from "@/entities/project";

import { projectKeys } from "@/entities/project";

/**
 * Refresh what a Team membership change (invite confirmed, member removed,
 * ownership handed over) stales in Projects: the Team's Projects, whose
 * `owner_id` is the Team Owner, and the Project lists that show them.
 * Other Teams' Projects and the Projects' nested queries keep their data.
 */
export async function invalidateTeamProjects(
    queryClient: QueryClient,
    teamId: string
): Promise<void> {
    const teamProjectIds = queryClient
        .getQueriesData<Project>({ queryKey: projectKeys.details() })
        .flatMap(([, project]) =>
            project?.team_id === teamId ? [project.id] : []
        );
    await Promise.all([
        queryClient.invalidateQueries({
            exact: true,
            queryKey: projectKeys.list(),
        }),
        queryClient.invalidateQueries({
            queryKey: projectKeys.listByTeam(teamId),
        }),
        ...teamProjectIds.map((projectId) =>
            queryClient.invalidateQueries({
                exact: true,
                queryKey: projectKeys.detail(projectId),
            })
        ),
    ]);
}
