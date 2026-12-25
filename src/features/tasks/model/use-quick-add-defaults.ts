import { useMemo } from "react";

import { useAuth } from "@/features/auth";
import { countTeamPeople, useProjectBoards } from "@/features/boards";
import { GUEST_SEED_ACTOR_ID, isGuest } from "@/features/guest-mode";
import { useProject, useProjectMembers } from "@/features/projects";
import {
    type QuickAddFields,
    resolveQuickAddDefaults,
} from "@/features/tasks/lib/resolve-quick-add-defaults";
import { useTeamOwnerProfile } from "@/features/teams";

/** Initial chips of a quick-add composer (Board column, Backlog section). */
export function useQuickAddDefaults(
    projectId: string,
    boardId: string
): QuickAddFields {
    const { user } = useAuth();
    const guest = isGuest();
    const { data: boards = [] } = useProjectBoards(projectId);
    const board = boards.find((item) => item.id === boardId);
    const { data: project } = useProject(projectId);
    const { data: members = [] } = useProjectMembers(projectId);
    const { data: ownerProfile } = useTeamOwnerProfile(
        guest ? undefined : project?.owner_id
    );

    const teamPeopleCount = guest
        ? 1
        : countTeamPeople({
              hasOwner: Boolean(ownerProfile ?? project?.owner_id),
              memberCount: members.length,
          });
    const autoAssignToCreator = board?.autoAssignToCreator === true;
    const currentUserId = guest ? GUEST_SEED_ACTOR_ID : (user?.id ?? null);
    const defaultTaskType = board?.defaultTaskType;

    return useMemo(
        () =>
            resolveQuickAddDefaults({
                autoAssignToCreator,
                currentUserId,
                defaultTaskType,
                teamPeopleCount,
            }),
        [autoAssignToCreator, currentUserId, defaultTaskType, teamPeopleCount]
    );
}
