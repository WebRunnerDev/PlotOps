import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useTasksUiStore } from "@/entities/task";
import { useAuth } from "@/features/auth";
import { useBoardColumns } from "@/features/boards";
import { useProject, useProjectAccess } from "@/features/projects";
import { todayIsoDate } from "@/features/sprints/api/sprints-api";
import { formatSprintDateRange } from "@/features/sprints/model/format-sprint-dates";
import { resolveSprintReportView } from "@/features/sprints/model/resolve-sprint-report-view";
import {
    useBoardSprints,
    useSprintMutations,
} from "@/features/sprints/model/use-sprints";
import { CloseSprintDialog } from "@/features/sprints/ui/sprint-lifecycle-dialogs";
import { SprintReportPanel } from "@/features/sprints/ui/sprint-report-panel";
import { SprintStateBadge } from "@/features/sprints/ui/sprint-state-badge";
import {
    SprintsPageFrame,
    SprintsPageHeader,
} from "@/features/sprints/ui/sprints-page";
import { useBoardTasks, withoutEpics } from "@/features/tasks";
import { TaskDrawer } from "@/features/tasks/ui";
import { appLocale } from "@/shared/lib/app-locale";
import { toQueryLoad } from "@/shared/lib/query-load-view";
import { useRetryFocus } from "@/shared/lib/use-retry-focus";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button, buttonVariants } from "@/shared/shadcn/ui/button";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { SkeletonRegion } from "@/shared/ui/loading-skeletons";

type SprintReportPageProperties = {
    boardId: string;
    projectId: string;
    sprintId: string;
};

/** One Sprint's report at its own URL (linkable from chat, PRs, notes). */
export function SprintReportPage({
    boardId,
    projectId,
    sprintId,
}: SprintReportPageProperties) {
    const { t } = useTranslation("board");
    const navigate = useNavigate();
    const { githubAccessToken } = useAuth();
    const { canManageBoard, isSettled } = useProjectAccess(projectId);
    const canManage = isSettled && canManageBoard;
    const { data: project } = useProject(projectId);
    const columnsApi = useBoardColumns(projectId, boardId);
    const tasksApi = useBoardTasks(projectId, boardId);
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const sprintsQuery = useBoardSprints(boardId);
    const sprintsData = sprintsQuery.data;
    const { removePast } = useSprintMutations(projectId, boardId);
    const [closeOpen, setCloseOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);

    const sprints = useMemo(() => sprintsData ?? [], [sprintsData]);
    const tasks = useMemo(() => withoutEpics(tasksApi.tasks), [tasksApi.tasks]);
    const foundSprint = sprints.find((item) => item.id === sprintId);
    const members = useMemo(
        () => tasks.filter((task) => task.sprintId === sprintId),
        [sprintId, tasks]
    );

    const backLink = (
        <Link
            className={cn(
                buttonVariants({ size: "sm", variant: "ghost" }),
                "-ml-2 self-start rounded-none text-muted-foreground"
            )}
            params={{ boardId, projectId }}
            to="/projects/$projectId/boards/$boardId/sprints"
        >
            <ArrowLeft data-icon="inline-start" />
            {t("sprintsPage.backToSprints")}
        </Link>
    );

    const view = resolveSprintReportView({
        columns: columnsApi.load,
        sprint: foundSprint,
        sprints: toQueryLoad(sprintsQuery),
        tasks: tasksApi.load,
    });

    const { headingReference, markRetryPressed, retryReference } =
        useRetryFocus(view.kind);

    if (view.kind === "loading") {
        return (
            <SprintsPageFrame>
                {backLink}
                <SprintReportSkeleton />
            </SprintsPageFrame>
        );
    }

    if (view.kind === "error") {
        const refetchers = {
            columns: columnsApi.refetch,
            sprints: sprintsQuery.refetch,
            tasks: tasksApi.refetch,
        };
        return (
            <SprintsPageFrame>
                {backLink}
                <Alert variant="destructive">
                    <AlertDescription>
                        {t("sprintsPage.reportLoadFailed")}
                    </AlertDescription>
                </Alert>
                <Button
                    className="self-start"
                    onClick={() => {
                        markRetryPressed();
                        for (const name of view.failed) {
                            void refetchers[name]();
                        }
                    }}
                    ref={retryReference}
                    type="button"
                    variant="outline"
                >
                    {t("sprints.retry")}
                </Button>
            </SprintsPageFrame>
        );
    }

    if (view.kind === "notFound") {
        return (
            <SprintsPageFrame>
                {backLink}
                <Alert variant="destructive">
                    <AlertDescription>
                        {t("sprintsPage.sprintNotFound")}
                    </AlertDescription>
                </Alert>
            </SprintsPageFrame>
        );
    }

    const { sprint } = view;
    const isPast = sprint.state === "closed" || sprint.state === "canceled";
    const dateRange = formatSprintDateRange({
        endsOn: sprint.endsOn,
        locale: appLocale(),
        startsOn: sprint.startsOn,
        today: todayIsoDate(),
    });

    const handleDelete = async () => {
        try {
            await removePast.mutateAsync(sprint.id);
            toast.success(t("sprints.pastDeleted", { name: sprint.name }));
            setDeleteOpen(false);
            void navigate({
                params: { boardId, projectId },
                to: "/projects/$projectId/boards/$boardId/sprints",
            });
        } catch {
            toast.error(t("sprints.pastDeleteFailed"));
        }
    };

    return (
        <SprintsPageFrame>
            {backLink}
            <SprintsPageHeader
                boardId={boardId}
                canManage={canManage}
                headingReference={headingReference}
                project={project}
                projectId={projectId}
                title={sprint.name}
            >
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                            <SprintStateBadge state={sprint.state} />
                            {dateRange ? <span>{dateRange}</span> : null}
                        </div>
                        {sprint.goal ? (
                            <p className="max-w-2xl text-ui text-muted-foreground text-pretty">
                                {sprint.goal}
                            </p>
                        ) : null}
                    </div>
                    {canManage ? (
                        <div className="flex shrink-0 gap-2">
                            {sprint.state === "active" ? (
                                <Button
                                    className="rounded-none"
                                    onClick={() => setCloseOpen(true)}
                                    size="sm"
                                    type="button"
                                >
                                    {t("sprints.close")}
                                </Button>
                            ) : null}
                            {isPast ? (
                                <Button
                                    className="rounded-none"
                                    onClick={() => setDeleteOpen(true)}
                                    size="sm"
                                    type="button"
                                    variant="ghost"
                                >
                                    {t("sprints.deletePast")}
                                </Button>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </SprintsPageHeader>

            {sprint.state === "draft" ? (
                <p className="text-ui text-muted-foreground">
                    {t("sprintsPage.draftNoReport")}
                </p>
            ) : (
                <section className="min-w-0 border border-border bg-card/50">
                    <SprintReportPanel
                        boardId={boardId}
                        canManage={canManage}
                        columns={columnsApi.columns}
                        onOpenTask={selectTask}
                        projectId={projectId}
                        sprint={sprint}
                        tasks={tasks}
                    />
                </section>
            )}

            {sprint.state === "active" ? (
                <CloseSprintDialog
                    activeSprints={sprints.filter(
                        (item) => item.state === "active"
                    )}
                    boardId={boardId}
                    columns={columnsApi.columns}
                    draftSprints={sprints.filter(
                        (item) => item.state === "draft"
                    )}
                    onOpenChange={setCloseOpen}
                    open={closeOpen}
                    projectId={projectId}
                    sprint={sprint}
                    tasks={members}
                />
            ) : null}

            <ConfirmDialog
                cancelLabel={t("sprints.deletePastKeep")}
                confirmLabel={t("sprints.deletePastConfirm")}
                description={t("sprints.deletePastDescription")}
                onCancel={() => setDeleteOpen(false)}
                onConfirm={handleDelete}
                open={deleteOpen}
                pending={removePast.isPending}
                title={t("sprints.deletePastTitle", { name: sprint.name })}
            />

            <TaskDrawer
                boardId={boardId}
                githubToken={githubAccessToken}
                projectId={projectId}
                repositories={project?.repositories ?? []}
            />
        </SprintsPageFrame>
    );
}

/** The page header, then the report panel: completion, stat tiles, chart. */
function SprintReportSkeleton() {
    return (
        <SkeletonRegion className="flex flex-col gap-8">
            <div className="flex flex-col gap-4 border-b border-primary/25 pb-5">
                <Skeleton className="h-7 w-40" />
                <Skeleton className="h-10 w-3/5 max-w-72" />
                <Skeleton className="h-5 w-2/5 max-w-48" />
            </div>
            <div className="flex flex-col gap-5 border border-border bg-card/50 px-3 py-4 sm:px-4">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-1.5 w-full" />
                <div className="grid grid-cols-2 gap-px sm:grid-cols-4">
                    {["done", "remaining", "committed", "scope"].map((stat) => (
                        <Skeleton className="h-18 rounded-none" key={stat} />
                    ))}
                </div>
                <Skeleton className="h-64 w-full rounded-none" />
            </div>
        </SkeletonRegion>
    );
}
