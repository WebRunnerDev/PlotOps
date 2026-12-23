import type { ReactNode } from "react";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/features/auth";
import { useBoardColumns, useProjectBoards } from "@/features/boards";
import { useProject, useProjectAccess } from "@/features/projects";
import {
    resolveSprintsPageLoad,
    sprintsPageLoadFailedMessage,
} from "@/features/sprints/model/resolve-sprints-page-load";
import { useBacklogFilters } from "@/features/sprints/model/use-backlog-filters";
import { useBacklogMoves } from "@/features/sprints/model/use-backlog-moves";
import { useBoardSprints } from "@/features/sprints/model/use-sprints";
import { BacklogFilterBar } from "@/features/sprints/ui/backlog-filter-bar";
import { BacklogHeader } from "@/features/sprints/ui/backlog-header";
import { BacklogPlanner } from "@/features/sprints/ui/backlog-planner";
import { BacklogSelectionBar } from "@/features/sprints/ui/backlog-selection-bar";
import { useBoardTasks, withoutEpics } from "@/features/tasks";
import { TaskDrawer } from "@/features/tasks/ui";
import { toQueryLoad } from "@/shared/lib/query-load-view";
import { useIdlePreload } from "@/shared/lib/use-idle-preload";
import { useRetryFocus } from "@/shared/lib/use-retry-focus";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";
import { preloadRichTextEditor } from "@/shared/ui/rich-text-editor";

type BacklogPageProperties = {
    boardId: string;
    projectId: string;
};

/**
 * Backlog: plan Drafts and the Active sprint from the Board's Tasks.
 * Loading, load errors and Retry come from `resolveSprintsPageLoad`, the
 * Sprints page's rule: the header stays on screen while the body shows a
 * skeleton (also when a request is paused offline) or the error with Retry.
 * The header's counts wait for data (a skeleton line, never "0 Tasks"), and
 * the error drops the new-Draft form and the filters: nothing to act on.
 * Filters and the selection are held here, so they are back after a Retry.
 */
export function BacklogPage({ boardId, projectId }: BacklogPageProperties) {
    useIdlePreload(preloadRichTextEditor);
    const { t } = useTranslation("board");
    const { githubAccessToken } = useAuth();
    const { canManageBoard, isSettled } = useProjectAccess(projectId);
    const canManage = isSettled && canManageBoard;
    const { data: project } = useProject(projectId);
    const boardsQuery = useProjectBoards(projectId);
    const columnsApi = useBoardColumns(projectId, boardId);
    const tasksApi = useBoardTasks(projectId, boardId);
    const { columns } = columnsApi;
    // Epics are listed in the Epics panel — never as Sprint / Backlog rows.
    const tasks = useMemo(() => withoutEpics(tasksApi.tasks), [tasksApi.tasks]);
    const sprintsQuery = useBoardSprints(boardId);
    const sprints = sprintsQuery.data ?? [];
    // The same requests and rule as the Sprints page: a failed refetch keeps
    // the cached data, a request paused offline is loading, not empty Sprints.
    const load = resolveSprintsPageLoad({
        boardFound: (boardsQuery.data ?? []).some(
            (board) => board.id === boardId
        ),
        boards: toQueryLoad(boardsQuery),
        columns: columnsApi.load,
        sprints: toQueryLoad(sprintsQuery),
        tasks: tasksApi.load,
    });
    const { headingReference, markRetryPressed, retryReference } =
        useRetryFocus(load.kind);
    const backlogFilters = useBacklogFilters({ boardId, columns, tasks });
    const backlogMoves = useBacklogMoves({ boardId, projectId, tasks });
    const { backlogTasks, filtersActive, visibleTasks } = backlogFilters;
    const { selectedCount } = backlogMoves;

    const actives = sprints.filter((sprint) => sprint.state === "active");
    const drafts = sprints.filter((sprint) => sprint.state === "draft");
    const pastSprintCount = sprints.filter(
        (sprint) => sprint.state === "closed" || sprint.state === "canceled"
    ).length;
    const planningSprints = [...actives, ...drafts];

    const refetchers = {
        boards: boardsQuery.refetch,
        columns: columnsApi.refetch,
        sprints: sprintsQuery.refetch,
        tasks: tasksApi.refetch,
    };

    return (
        <BacklogPageFrame>
            <BacklogHeader
                backlogCount={backlogTasks.length}
                boardId={boardId}
                canManage={canManage}
                headingReference={headingReference}
                loadKind={load.kind}
                projectId={projectId}
                sprintCount={planningSprints.length}
            >
                {load.kind === "error" ||
                load.kind === "boardNotFound" ? null : (
                    <BacklogFilterBar
                        backlogFilters={backlogFilters}
                        boardId={boardId}
                        projectId={projectId}
                    />
                )}
            </BacklogHeader>

            {/* The header keeps the Board switcher, the way to another Board. */}
            {load.kind === "boardNotFound" ? (
                <Alert className="rounded-none" variant="destructive">
                    <AlertDescription>{t("boardNotFound")}</AlertDescription>
                </Alert>
            ) : null}

            {load.kind === "error" ? (
                <div className="relative flex flex-col items-start gap-4">
                    <Alert className="rounded-none" variant="destructive">
                        <AlertDescription>
                            {t(sprintsPageLoadFailedMessage(load.failed))}
                        </AlertDescription>
                    </Alert>
                    <Button
                        className="rounded-none"
                        onClick={() => {
                            markRetryPressed();
                            for (const name of load.failed) {
                                void refetchers[name]();
                            }
                        }}
                        ref={retryReference}
                        type="button"
                        variant="outline"
                    >
                        {t("sprints.retry")}
                    </Button>
                </div>
            ) : null}

            {load.kind === "loading" ? (
                <div
                    className="relative flex flex-col gap-8 motion-reveal [animation-delay:120ms]"
                    role="status"
                >
                    <span className="sr-only">{t("common:loading")}</span>
                    <Skeleton className="h-40 w-full rounded-none" />
                    <Skeleton className="h-64 w-full rounded-none" />
                </div>
            ) : null}

            {load.kind === "ready" ? (
                <>
                    {canManage && planningSprints.length === 0 ? (
                        <Alert className="relative motion-reveal rounded-none border-primary/25 [animation-delay:80ms]">
                            <AlertDescription>
                                {t("sprints.emptyPlanningHint")}
                            </AlertDescription>
                        </Alert>
                    ) : null}

                    {filtersActive && visibleTasks.length === 0 ? (
                        <div className="relative flex flex-col items-start gap-3 border border-dashed border-primary/30 bg-card/40 px-4 py-8 motion-reveal [animation-delay:100ms]">
                            <p className="text-ui text-muted-foreground">
                                {t("sprints.noFilterMatches")}
                            </p>
                            <Button
                                className="rounded-none"
                                onClick={backlogFilters.clearFilters}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {t("sprints.clearFilters")}
                            </Button>
                        </div>
                    ) : null}

                    {canManage && selectedCount > 0 ? (
                        <BacklogSelectionBar
                            isMoving={backlogMoves.isMoving}
                            moveValue={backlogMoves.bulkMoveValue}
                            onClear={() => backlogMoves.setRowSelection({})}
                            onMove={backlogMoves.handleBulkMove}
                            planningSprints={planningSprints}
                            selectedCount={selectedCount}
                        />
                    ) : null}

                    <BacklogPlanner
                        actives={actives}
                        backlogFilters={backlogFilters}
                        backlogMoves={backlogMoves}
                        boardId={boardId}
                        canManage={canManage}
                        columns={columns}
                        drafts={drafts}
                        pastSprintCount={pastSprintCount}
                        planningSprints={planningSprints}
                        projectId={projectId}
                        tasks={tasks}
                    />

                    {canManage && selectedCount > 0 ? (
                        // Room to scroll the last rows above the fixed selection bar.
                        <div aria-hidden className="h-28 shrink-0 sm:h-14" />
                    ) : null}

                    <TaskDrawer
                        boardId={boardId}
                        githubToken={githubAccessToken}
                        projectId={projectId}
                        repositories={project?.repositories ?? []}
                    />
                </>
            ) : null}
        </BacklogPageFrame>
    );
}

function BacklogPageFrame({ children }: { children: ReactNode }) {
    return (
        <div className="relative mx-auto flex h-full w-full min-w-0 max-w-6xl flex-col xl:max-w-7xl gap-8 px-4 py-6 sm:gap-10 sm:px-6 sm:py-8">
            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 -top-8 h-72 bg-auth-atmosphere opacity-85 sm:-top-10 sm:h-80"
            />
            <div className="relative flex flex-col gap-8 sm:gap-10">
                {children}
            </div>
        </div>
    );
}
