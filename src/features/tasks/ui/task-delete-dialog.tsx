import { useTranslation } from "react-i18next";

import type { useTaskArchiveActions } from "@/features/tasks/model/use-task-archive-actions";

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/shadcn/ui/alert-dialog";

export function TaskDeleteDialog({
    archiveActions,
}: {
    archiveActions: ReturnType<typeof useTaskArchiveActions>;
}) {
    const { t } = useTranslation("board");
    const { closeDeleteDialog, deleteTarget, handleConfirmDelete, isDeleting } =
        archiveActions;
    return (
        <AlertDialog
            onOpenChange={(open) => {
                if (!open) closeDeleteDialog();
            }}
            open={deleteTarget !== null}
        >
            <AlertDialogContent size="sm">
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {t("tasks.deleteTitle", {
                            key: deleteTarget?.key ?? "",
                        })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {t("tasks.deleteDescription", {
                            title: deleteTarget?.title ?? "",
                        })}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isDeleting}>
                        {t("tasks.deleteCancel")}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isDeleting}
                        onClick={() => {
                            void handleConfirmDelete();
                        }}
                        variant="destructive"
                    >
                        {t("tasks.deleteConfirm")}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
