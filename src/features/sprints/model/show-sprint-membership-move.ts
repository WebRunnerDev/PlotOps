import type { QueryClient } from "@tanstack/react-query";

import {
    applySprintMembershipUpdates,
    type SprintMembershipUpdate,
} from "@/features/sprints/model/plan-sprint-membership-move";
import {
    editTasksOptimistically,
    type TasksCacheRollback,
} from "@/features/tasks";

/**
 * Show a Sprint membership move in the Board's Tasks cache before it is
 * written. The rollback for a failed write undoes only this move: another
 * edit still in flight (a title, another move) stays.
 */
export function showSprintMembershipMove(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    updates: readonly SprintMembershipUpdate[]
): TasksCacheRollback {
    return editTasksOptimistically(
        queryClient,
        projectId,
        boardId,
        (current) => ({
            ...current,
            tasks: applySprintMembershipUpdates(current.tasks, updates),
        })
    );
}
