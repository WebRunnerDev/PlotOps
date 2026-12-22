import { useTranslation } from "react-i18next";

import type { useTaskArchiveActions } from "@/features/tasks/model/use-task-archive-actions";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

export function TaskDeleteDialog({
    archiveActions,
}: {
    archiveActions: ReturnType<typeof useTaskArchiveActions>;
}) {
    const { t } = useTranslation("board");
    const { closeDeleteDialog, deleteTarget, handleConfirmDelete, isDeleting } =
        archiveActions;
    return (
        <ConfirmDialog
            cancelLabel={t("tasks.deleteCancel")}
            confirmLabel={t("tasks.deleteConfirm")}
            description={t("tasks.deleteDescription", {
                title: deleteTarget?.title ?? "",
            })}
            onCancel={closeDeleteDialog}
            onConfirm={() => {
                void handleConfirmDelete();
            }}
            open={deleteTarget !== null}
            pending={isDeleting}
            title={t("tasks.deleteTitle", { key: deleteTarget?.key ?? "" })}
        />
    );
}
