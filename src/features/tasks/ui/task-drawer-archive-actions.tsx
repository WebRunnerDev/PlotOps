import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { useTaskArchiveActions } from "@/features/tasks/model/use-task-archive-actions";

import { DRAWER_ACTION_CLASS } from "@/features/tasks/ui/task-drawer-classes";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";

/** Archive, or Restore and Delete once the Task is archived. */
export function TaskDrawerArchiveActions({
    archiveActions,
    canDelete,
    isArchived,
}: {
    archiveActions: ReturnType<typeof useTaskArchiveActions>;
    canDelete: boolean;
    isArchived: boolean;
}) {
    const { t } = useTranslation("board");
    const {
        handleArchive,
        handleRestore,
        isArchiving,
        isDeleting,
        isRestoring,
        openDeleteDialog,
    } = archiveActions;
    return (
        <div className="mt-auto flex flex-col gap-2 border-t border-primary/20 pt-4">
            {canDelete && !isArchived ? (
                <Button
                    className={cn("w-full", DRAWER_ACTION_CLASS)}
                    disabled={isArchiving}
                    onClick={() => {
                        void handleArchive();
                    }}
                    type="button"
                    variant="outline"
                >
                    <Archive data-icon="inline-start" />
                    {t("archive.action")}
                </Button>
            ) : undefined}
            {canDelete && isArchived ? (
                <>
                    <Button
                        className={cn("w-full", DRAWER_ACTION_CLASS)}
                        disabled={isRestoring}
                        onClick={() => {
                            void handleRestore();
                        }}
                        type="button"
                        variant="outline"
                    >
                        <RotateCcw data-icon="inline-start" />
                        {t("archive.restore")}
                    </Button>
                    <Button
                        className="w-full rounded-none"
                        disabled={isDeleting}
                        onClick={openDeleteDialog}
                        type="button"
                        variant="destructive"
                    >
                        <Trash2 data-icon="inline-start" />
                        {t("tasks.delete")}
                    </Button>
                </>
            ) : undefined}
        </div>
    );
}
