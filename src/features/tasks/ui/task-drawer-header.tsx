import { SquareKanban } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Task } from "@/entities/task";

import { DRAWER_ACTION_CLASS } from "@/features/tasks/ui/task-drawer-classes";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "@/shared/shadcn/ui/drawer";

export function TaskDrawerHeader({
    boardName,
    isArchived,
    onOpenOnBoard,
    peek,
    projectName,
    task,
}: {
    boardName: string | undefined;
    isArchived: boolean;
    onOpenOnBoard: () => void;
    /** Task Peek: names the Project and Board and offers "Open on board". */
    peek: boolean;
    projectName: string | undefined;
    task: Task;
}) {
    const { t } = useTranslation("board");
    return (
        <DrawerHeader
            className={cn(
                "shrink-0 border-b border-primary/20 px-4 py-2.5 text-left",
                isArchived &&
                    "bg-linear-to-t from-amber-500/50 to-transparent dark:from-amber-900/50 dark:to-transparent"
            )}
        >
            <div className="flex min-w-0 items-center justify-between gap-3">
                <p className="flex min-w-0 flex-wrap items-center gap-2 text-meta text-muted-foreground">
                    <span
                        aria-hidden
                        className="size-1.5 shrink-0 bg-primary"
                    />
                    <span className="font-mono text-code text-foreground/80">
                        {task.key}
                    </span>
                    {isArchived ? ` · ${t("archive.badge")}` : undefined}
                    {peek && (projectName || boardName) ? (
                        <span className="min-w-0 truncate">
                            {[projectName, boardName]
                                .filter(Boolean)
                                .join(" / ")}
                        </span>
                    ) : undefined}
                </p>
                {peek ? (
                    <Button
                        className={cn("shrink-0", DRAWER_ACTION_CLASS)}
                        data-testid="task-peek-open-on-board"
                        onClick={onOpenOnBoard}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        <SquareKanban data-icon="inline-start" />
                        {t("peek.openOnBoard")}
                    </Button>
                ) : undefined}
            </div>
            <DrawerTitle className="sr-only">{task.title}</DrawerTitle>
            <DrawerDescription
                className={
                    isArchived ? "text-code text-muted-foreground" : "sr-only"
                }
            >
                {isArchived
                    ? t("archive.drawerDescription")
                    : t("drawerDescription")}
            </DrawerDescription>
        </DrawerHeader>
    );
}
