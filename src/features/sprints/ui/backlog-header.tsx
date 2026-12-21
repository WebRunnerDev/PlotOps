import type { ReactNode, RefObject } from "react";

import { Link } from "@tanstack/react-router";
import { ChartColumn, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { toBoardSettingsRepositories } from "@/features/boards";
import { BoardSwitcher } from "@/features/boards/ui";
import { projectHasGithubRepo, useProject } from "@/features/projects";
import { useSprintMutations } from "@/features/sprints/model/use-sprints";
import { cn } from "@/shared/lib/utils";
import { Button, buttonVariants } from "@/shared/shadcn/ui/button";
import { Input } from "@/shared/shadcn/ui/input";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";

type BacklogHeaderProperties = {
    backlogCount: number;
    boardId: string;
    canManage: boolean;
    /** The filters, under the title. */
    children?: ReactNode;
    headingReference: RefObject<HTMLHeadingElement | null>;
    /**
     * `boardNotFound` keeps only the Board switcher and the title: the other
     * links and the new-Draft form would act on the missing Board.
     */
    loadKind: "boardNotFound" | "error" | "loading" | "ready";
    projectId: string;
    sprintCount: number;
};

/**
 * Board switcher, title with the counts, and the new-Draft form. Stays on
 * screen while the body loads or fails, and so keeps a typed Draft name; when
 * the Board is not found it is the way to another Board.
 */
export function BacklogHeader({
    backlogCount,
    boardId,
    canManage,
    children,
    headingReference,
    loadKind,
    projectId,
    sprintCount,
}: BacklogHeaderProperties) {
    const { t } = useTranslation("board");
    const { data: project } = useProject(projectId);
    const { createDraft } = useSprintMutations(projectId, boardId);
    const [newName, setNewName] = useState("");

    useEffect(() => {
        setNewName("");
    }, [boardId]);

    const handleCreateDraft = async () => {
        const name = newName.trim();
        if (!name) return;
        try {
            await createDraft.mutateAsync({ name });
            setNewName("");
            toast.success(t("sprints.draftCreated"));
        } catch {
            toast.error(t("sprints.draftCreateFailed"));
        }
    };

    return (
        <header className="relative flex flex-col gap-4 border-b border-primary/25 pb-5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 motion-reveal">
                <BoardSwitcher
                    boardId={boardId}
                    canManage={canManage}
                    destination="backlog"
                    projectId={projectId}
                    repositories={
                        project && projectHasGithubRepo(project.github_repo_id)
                            ? toBoardSettingsRepositories(project.repositories)
                            : []
                    }
                />
                {loadKind === "boardNotFound" ? null : (
                    <Link
                        className={cn(
                            buttonVariants({ size: "sm", variant: "ghost" }),
                            "rounded-none text-muted-foreground"
                        )}
                        params={{ boardId, projectId }}
                        to="/projects/$projectId/boards/$boardId/sprints"
                    >
                        <ChartColumn data-icon="inline-start" />
                        {t("sprints.openSprintsPage")}
                    </Link>
                )}
            </div>

            <div
                className="flex min-w-0 flex-col gap-3 motion-reveal sm:flex-row sm:items-end sm:justify-between"
                style={{ animationDelay: "60ms" }}
            >
                <div className="flex min-w-0 flex-col gap-1">
                    <h1
                        className="min-w-0 font-heading text-[clamp(1.75rem,1rem+2vw,2.5rem)] font-bold leading-tight tracking-[-0.03em] text-balance wrap-break-word outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        ref={headingReference}
                        tabIndex={-1}
                    >
                        {t("sprints.backlogTitle")}
                    </h1>
                    {loadKind === "ready" ? (
                        <p className="text-ui text-muted-foreground">
                            {t("sprints.backlogSummary", {
                                backlog: backlogCount,
                                sprints: sprintCount,
                            })}
                        </p>
                    ) : null}
                    {loadKind === "loading" ? (
                        <Skeleton className="h-5 w-56 max-w-full" />
                    ) : null}
                </div>

                {canManage &&
                (loadKind === "loading" || loadKind === "ready") ? (
                    <form
                        className="flex min-w-0 gap-2"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleCreateDraft();
                        }}
                    >
                        <Input
                            aria-label={t("sprints.newDraftPlaceholder")}
                            className="min-w-0 flex-1 rounded-none border-primary/25 bg-input/30 shadow-none focus-visible:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-56 sm:flex-none"
                            onChange={(event) => setNewName(event.target.value)}
                            placeholder={t("sprints.newDraftPlaceholder")}
                            value={newName}
                        />
                        <Button
                            className="shrink-0 rounded-none"
                            disabled={createDraft.isPending || !newName.trim()}
                            size="sm"
                            type="submit"
                        >
                            <Plus data-icon="inline-start" />
                            {t("sprints.createDraft")}
                        </Button>
                    </form>
                ) : null}
            </div>

            {children}
        </header>
    );
}
