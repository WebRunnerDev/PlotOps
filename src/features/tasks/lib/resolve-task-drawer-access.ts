import type { Task } from "@/entities/task";
import type { useProjectAccess } from "@/features/projects";

export type TaskDrawerAccess = ReturnType<typeof resolveTaskDrawerAccess>;

/**
 * What the signed-in user may do with the open Task: their Role in the
 * Project, less what an archived Task and the Parent Task rules forbid.
 * Nothing is allowed until the Role has loaded (`isSettled`).
 */
export function resolveTaskDrawerAccess({
    projectAccess: {
        canCreateTasks,
        canDeleteTasks,
        canEditEstimate,
        canEditTasks,
        canManageBoard,
        isSettled,
    },
    subtaskCount,
    task,
}: {
    projectAccess: Pick<
        ReturnType<typeof useProjectAccess>,
        | "canCreateTasks"
        | "canDeleteTasks"
        | "canEditEstimate"
        | "canEditTasks"
        | "canManageBoard"
        | "isSettled"
    >;
    /** Subtasks of the Task that are not archived. */
    subtaskCount: number;
    task: Task | undefined;
}) {
    const isArchived = Boolean(task?.archivedAt);
    const canEdit = isSettled && canEditTasks && !isArchived;
    const hasNoParent = task?.parentId == undefined;
    return {
        canAddSubtask: canEdit && hasNoParent,
        canCreateLabels: isSettled && canManageBoard,
        canCreateTasks: isSettled && canCreateTasks && !isArchived,
        canDelete: isSettled && canDeleteTasks,
        canEdit,
        canManageEpics: isSettled && canCreateTasks,
        canMoveToSprint: isSettled && canManageBoard,
        canRemoveParent:
            isSettled && canCreateTasks && !isArchived && !hasNoParent,
        canSetEstimate: isSettled && canEditEstimate && !isArchived,
        canSetParent: canEdit && hasNoParent && subtaskCount === 0,
        isArchived,
    };
}
