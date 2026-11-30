import type { TaskSprintsPort } from "@/features/tasks";

import { resolveSprintsProvider } from "@/features/sprints/api/resolve-sprints-provider";

import { invalidateSprintBoardCaches } from "./invalidate-sprint-board";
import { planSprintMembershipMove } from "./plan-sprint-membership-move";
import { useBoardSprints } from "./use-sprints";

/** `sprints` side of the Task ↔ Sprint port; the app passes it to `TaskSprintsPortProvider`. */
export const sprintsTaskPort: TaskSprintsPort = {
    assignMovedTasksToSprint: async ({
        guest,
        targetBoardId,
        targetSprintId,
        targetTasks,
        taskIds,
    }) => {
        const sprintsProvider = resolveSprintsProvider(guest);
        const targetSprints =
            await sprintsProvider.fetchBoardSprints(targetBoardId);
        const targetSprint = targetSprints.find(
            (sprint) => sprint.id === targetSprintId
        );
        if (
            !targetSprint ||
            (targetSprint.state !== "draft" && targetSprint.state !== "active")
        ) {
            throw new Error(
                "Target sprint must be a draft or active sprint on the destination board"
            );
        }

        const membershipUpdates = planSprintMembershipMove({
            targetSprintId,
            taskIds,
            tasks: targetTasks,
        });
        await sprintsProvider.assignTasksToSprint(membershipUpdates);
    },
    invalidateBoardSprints: invalidateSprintBoardCaches,
    useBoardSprints,
};
