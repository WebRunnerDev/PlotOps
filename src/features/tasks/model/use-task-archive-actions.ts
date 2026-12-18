import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task } from "@/entities/task";

import { useTasksUiStore } from "@/entities/task";
import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
} from "@/features/tasks/lib/task-structure";
import { useArchiveTasks } from "@/features/tasks/model/use-archive-tasks";
import { useDeleteTasks } from "@/features/tasks/model/use-delete-tasks";

/**
 * Archiving, restoring and deleting the open Task. Call it in the drawer.
 * Archive closes the drawer before its request ends. Delete keeps the Task on
 * screen until the server answers: hiding it first closes the modal drawer,
 * and a refused delete opens it again over the confirm dialog, hiding that
 * dialog from screen readers (BUG-350).
 */
export function useTaskArchiveActions({
    boardId,
    projectId,
    task,
}: {
    boardId: string;
    projectId: string;
    task: Task | undefined;
}) {
    const { t } = useTranslation("board");
    const { archiveTask, restoreTask } = useArchiveTasks(projectId, boardId);
    const { deleteTask } = useDeleteTasks(projectId, boardId);
    const clearSelectedTask = useTasksUiStore(
        (state) => state.clearSelectedTask
    );
    const [deleteTarget, setDeleteTarget] = useState<null | {
        id: string;
        key: string;
        title: string;
    }>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);
    const [isRestoring, setIsRestoring] = useState(false);
    const isArchived = Boolean(task?.archivedAt);

    const handleArchive = async () => {
        if (!task || isArchiving || isArchived) return;
        const { id, key } = task;
        setIsArchiving(true);
        // Clear first so archived-query fallback cannot reopen the drawer.
        clearSelectedTask();
        try {
            await archiveTask(id);
            toast.success(t("archive.archived", { key }));
        } catch (error) {
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("archive.archiveFailed")
            );
        } finally {
            setIsArchiving(false);
        }
    };

    const handleRestore = async () => {
        if (!task || isRestoring || !isArchived) return;
        setIsRestoring(true);
        try {
            await restoreTask(task.id);
            toast.success(t("archive.restored", { key: task.key }));
        } catch {
            toast.error(t("archive.restoreFailed"));
        } finally {
            setIsRestoring(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget || isDeleting) return;

        const { id, key } = deleteTarget;
        setIsDeleting(true);
        try {
            // The drawer shows this Task: it must stay open until the
            // server answers (see `deleteTask`).
            await deleteTask(id, { hideFirst: false });
            setDeleteTarget(null);
            clearSelectedTask();
            toast.success(t("tasks.deleted", { key }));
        } catch (error) {
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("tasks.deleteFailed")
            );
        } finally {
            setIsDeleting(false);
        }
    };

    const openDeleteDialog = () => {
        if (!task) return;
        setDeleteTarget({ id: task.id, key: task.key, title: task.title });
    };

    const closeDeleteDialog = () => {
        if (!isDeleting) setDeleteTarget(null);
    };

    return {
        closeDeleteDialog,
        deleteTarget,
        handleArchive,
        handleConfirmDelete,
        handleRestore,
        isArchiving,
        isDeleting,
        isRestoring,
        openDeleteDialog,
    };
}
