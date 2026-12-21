import { GitBranch, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/features/auth";
import {
    toBoardSettingsRepositories,
    useProjectBoards,
} from "@/features/boards";
import { BoardSwitcher } from "@/features/boards/ui";
import {
    projectHasGithubRepo,
    useProject,
    useProjectAccess,
} from "@/features/projects";
import { BoardSprintControls } from "@/features/sprints/ui";
import { BoardArchiveDialog } from "@/features/tasks/ui";
import { useIdlePreload } from "@/shared/lib/use-idle-preload";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { preloadRichTextEditor } from "@/shared/ui/rich-text-editor";
import { resolveBoardBaseBranchChips } from "@/widgets/kanban-board/model/resolve-board-base-branch-chips";
import { resolveBoardNewTaskCtaVisible } from "@/widgets/kanban-board/model/resolve-board-new-task-cta-visible";
import { resolveBoardPagePresence } from "@/widgets/kanban-board/model/resolve-board-page-presence";

import { BoardLoading } from "./board-loading";
import { KanbanBoard } from "./kanban-board";

type BoardPageProperties = {
    boardId: string;
    projectId: string;
};

export function BoardPage({ boardId, projectId }: BoardPageProperties) {
    useIdlePreload(preloadRichTextEditor);
    const { t } = useTranslation("board");
    const { githubAccessToken } = useAuth();
    const {
        data: project,
        error,
        isPending: projectLoading,
    } = useProject(projectId);
    const {
        data: boards = [],
        isError: boardsError,
        isPending: boardsLoading,
    } = useProjectBoards(projectId);
    const {
        canCreateTasks,
        canManageBoard,
        isError: accessError,
        isSettled,
    } = useProjectAccess(projectId);
    const [openCreateTaskRequestKey, setOpenCreateTaskRequestKey] = useState(0);
    const showNewTaskCta = resolveBoardNewTaskCtaVisible({
        canCreateTasks,
        isSettled,
    });

    const presence = resolveBoardPagePresence({
        boardId,
        boards: boards.map((board) => ({
            baseBranch: board.baseBranch,
            id: board.id,
            isDevelopment: board.isDevelopment,
        })),
        boardsError,
        boardsLoading,
        project,
        projectError: Boolean(error) && !project,
        projectLoading,
    });

    if (
        presence.kind === "project-loading" ||
        presence.kind === "boards-loading"
    ) {
        return <BoardLoading />;
    }

    if (presence.kind === "project-error") {
        return (
            <div className="flex flex-col gap-4 p-4">
                <Alert variant="destructive">
                    <AlertDescription>{t("projectError")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    if (presence.kind === "boards-error") {
        return (
            <div className="flex flex-col gap-4 p-4">
                <Alert variant="destructive">
                    <AlertDescription>{t("boardsLoadFailed")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    // The Board switcher stays: the way to another Board of the Project.
    if (presence.kind === "board-not-found") {
        return (
            <div className="flex flex-col gap-4 p-4">
                <BoardSwitcher
                    boardId={boardId}
                    canManage={isSettled && canManageBoard}
                    projectId={projectId}
                    repositories={
                        project && projectHasGithubRepo(project.github_repo_id)
                            ? toBoardSettingsRepositories(project.repositories)
                            : []
                    }
                />
                <Alert variant="destructive">
                    <AlertDescription>{t("boardNotFound")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    if (!project) {
        return (
            <div className="flex flex-col gap-4 p-4">
                <Alert variant="destructive">
                    <AlertDescription>{t("projectError")}</AlertDescription>
                </Alert>
            </div>
        );
    }

    const { currentBoard } = presence;
    const currentBoardRecord = boards.find(
        (board) => board.id === currentBoard.id
    );
    const baseBranchChips = resolveBoardBaseBranchChips({
        isDevelopment: currentBoard.isDevelopment,
        repositories: project.repositories,
        repositoryBaseBranches:
            currentBoardRecord?.repositoryBaseBranches ?? [],
    });

    return (
        <div className="@container/board scrollbar-board h-full overflow-x-auto overflow-y-hidden">
            <div className="flex h-full w-max min-w-full flex-col gap-3 pt-2">
                <header className="sticky left-0 z-10 w-[100cqw] shrink-0 border-b border-primary/25 bg-background/90 px-3 py-2 backdrop-blur-md sm:px-12">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <BoardSwitcher
                            boardId={boardId}
                            canManage={isSettled && canManageBoard}
                            projectId={projectId}
                            repositories={
                                projectHasGithubRepo(project.github_repo_id)
                                    ? toBoardSettingsRepositories(
                                          project.repositories
                                      )
                                    : []
                            }
                        />
                        {baseBranchChips.length > 0 ? (
                            <ul
                                aria-label={t("boards.baseBranches")}
                                className="flex min-w-0 flex-wrap items-center gap-1"
                            >
                                {baseBranchChips.map((chip) => {
                                    const label = (
                                        <>
                                            <GitBranch
                                                aria-hidden
                                                className="size-3.5 shrink-0"
                                            />
                                            {chip.repoLabel ? (
                                                <span className="text-muted-foreground/70">
                                                    {chip.repoLabel}:
                                                </span>
                                            ) : undefined}
                                            <span className="truncate">
                                                {chip.branch}
                                            </span>
                                        </>
                                    );
                                    return (
                                        <li
                                            className="min-w-0"
                                            key={chip.repositoryId}
                                        >
                                            {chip.url ? (
                                                <a
                                                    className="inline-flex h-8 min-w-0 items-center gap-1.5 border border-transparent px-1.5 text-code text-muted-foreground transition-colors duration-150 ease-[var(--ease-out-quart)] hover:border-border hover:bg-primary/5 hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                                                    href={chip.url}
                                                    rel="noreferrer noopener"
                                                    target="_blank"
                                                >
                                                    {label}
                                                </a>
                                            ) : (
                                                <span className="inline-flex h-8 min-w-0 items-center gap-1.5 px-1.5 text-code text-muted-foreground">
                                                    {label}
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : undefined}
                        <div className="flex min-w-0 flex-wrap items-stretch gap-2">
                            <BoardSprintControls
                                boardId={boardId}
                                projectId={projectId}
                            />
                            <BoardArchiveDialog
                                boardId={boardId}
                                projectId={projectId}
                            />
                        </div>
                        {showNewTaskCta ? (
                            <Button
                                className="ml-auto min-h-9 min-w-0 shrink rounded-none sm:min-h-0"
                                onClick={() =>
                                    setOpenCreateTaskRequestKey(
                                        (key) => key + 1
                                    )
                                }
                                size="xs"
                                type="button"
                            >
                                <Plus aria-hidden data-icon="inline-start" />
                                <span className="truncate">
                                    {t("tasks.newTask")}
                                </span>
                            </Button>
                        ) : undefined}
                    </div>
                    {accessError ? (
                        <Alert className="mt-2" variant="destructive">
                            <AlertDescription>
                                {t("accessLoadFailed")}
                            </AlertDescription>
                        </Alert>
                    ) : undefined}
                </header>

                <div className="min-h-0 min-w-0 flex-1 px-3 sm:px-12">
                    <KanbanBoard
                        boardId={currentBoard.id}
                        githubToken={githubAccessToken}
                        openCreateTaskRequestKey={openCreateTaskRequestKey}
                        projectId={projectId}
                        repositories={project.repositories}
                    />
                </div>
            </div>
        </div>
    );
}
