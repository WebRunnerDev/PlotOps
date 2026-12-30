import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { projectKeys } from "@/entities/project";
import { taskKeys } from "@/entities/task";
import {
    fetchProjectMoveTargets,
    moveProjectToTeam,
} from "@/features/projects/api/move-project-api";
import { ALWAYS_STALE_MS } from "@/shared/api/stale-times";

/**
 * Move the Project into another Team (Owner of its Team, Admin+ of the
 * target; TASK-341). Afterwards the Project lists and details read the new
 * Team, and Team Tasks of both Teams drop or gain its Tasks.
 */
export function useMoveProject(projectId: string, sourceTeamId: string) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (targetTeamId: string) =>
            moveProjectToTeam(projectId, targetTeamId),
        onSuccess: (_data, targetTeamId) => {
            void queryClient.invalidateQueries({ queryKey: projectKeys.all });
            void queryClient.invalidateQueries({
                queryKey: taskKeys.team(sourceTeamId),
            });
            void queryClient.invalidateQueries({
                queryKey: taskKeys.team(targetTeamId),
            });
        },
    });
}

/**
 * Teams the Project may move to, with what refuses each move. Read only for
 * the Owner of the Project's Team (`enabled`); never served stale, since the
 * counts decide whether the button is enabled.
 */
export function useProjectMoveTargets(projectId: string, enabled: boolean) {
    return useQuery({
        enabled: enabled && Boolean(projectId),
        queryFn: () => fetchProjectMoveTargets(projectId),
        queryKey: projectKeys.moveTargets(projectId),
        staleTime: ALWAYS_STALE_MS,
    });
}
