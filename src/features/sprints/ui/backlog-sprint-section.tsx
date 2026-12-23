import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";

import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, MoreHorizontal, Play } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskEstimate } from "@/entities/task";
import type { Sprint } from "@/features/sprints/model/types";

import { isTaskEstimate } from "@/entities/task";
import { todayIsoDate } from "@/features/sprints/api/sprints-api";
import { sprintDropId } from "@/features/sprints/lib/backlog-drop-target";
import { formatSprintSizeLabel } from "@/features/sprints/lib/format-sprint-size-label";
import { buildSprintReportSummary } from "@/features/sprints/model/build-sprint-report-summary";
import { formatSprintDateRange } from "@/features/sprints/model/format-sprint-dates";
import { useSprintMutations } from "@/features/sprints/model/use-sprints";
import { ActiveSprintLiveStrip } from "@/features/sprints/ui/active-sprint-live-strip";
import { BacklogAddTask } from "@/features/sprints/ui/backlog-add-task";
import { BacklogSectionShell } from "@/features/sprints/ui/backlog-section-shell";
import {
    CancelSprintDialog,
    CloseSprintDialog,
    StartSprintDialog,
} from "@/features/sprints/ui/sprint-lifecycle-dialogs";
import { SprintStateBadge } from "@/features/sprints/ui/sprint-state-badge";
import {
    sprintHeadingId,
    sprintSectionId,
    SprintTaskTable,
} from "@/features/sprints/ui/sprint-task-table";
import { WindowedSprintTaskTable } from "@/features/sprints/ui/windowed-sprint-task-table";
import { useProjectEpics } from "@/features/tasks";
import { appLocale } from "@/shared/lib/app-locale";
import { SPRING_PRESS } from "@/shared/lib/ease";
import { cn } from "@/shared/lib/utils";
import { Button, buttonVariants } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";

/** One planned Sprint: its state and actions, its Tasks and their dialogs. */
export function BacklogSprintSection({
    actives,
    allTasks,
    boardId,
    canManage,
    columns,
    drafts,
    draggingTaskIds,
    firstColumnId,
    labels,
    onEstimateChange,
    onFilterUnestimated,
    onOpenTask,
    onRowSelectionChange,
    projectId,
    resetKey,
    rowSelection,
    sprint,
    tasks,
}: {
    actives: Sprint[];
    allTasks: Task[];
    boardId: string;
    canManage: boolean;
    columns: Array<{ id: string; isDone: boolean; name: string }>;
    drafts: Sprint[];
    draggingTaskIds: string[];
    firstColumnId?: string;
    labels: Parameters<typeof SprintTaskTable>[0]["labels"];
    onEstimateChange?: (taskId: string, estimate: null | TaskEstimate) => void;
    onFilterUnestimated?: () => void;
    onOpenTask: (taskId: string) => void;
    onRowSelectionChange: OnChangeFn<RowSelectionState>;
    projectId: string;
    resetKey: string;
    rowSelection: RowSelectionState;
    sprint: Sprint;
    /** Member Tasks that pass the toolbar filters (table rows). */
    tasks: Task[];
}) {
    const { t } = useTranslation("board");
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const { removeDraft } = useSprintMutations(projectId, boardId);
    const { epicsById } = useProjectEpics(projectId);
    const [startOpen, setStartOpen] = useState(false);
    const [closeOpen, setCloseOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);

    // Dialogs act on every member, not only the rows the toolbar filters show.
    const memberTasks = useMemo(
        () => allTasks.filter((task) => task.sprintId === sprint.id),
        [allTasks, sprint.id]
    );
    const unestimatedCount = memberTasks.filter(
        (task) => !isTaskEstimate(task.estimate)
    ).length;
    const isActive = sprint.state === "active";
    const progress = useMemo(
        () =>
            isActive
                ? buildSprintReportSummary({
                      columns,
                      events: [],
                      sprint,
                      tasks: allTasks,
                  })
                : undefined,
        [allTasks, columns, isActive, sprint]
    );
    const dateRange = formatSprintDateRange({
        endsOn: sprint.endsOn,
        locale: appLocale(),
        startsOn: sprint.startsOn,
        today: todayIsoDate(),
    });
    const unestimatedChip =
        onFilterUnestimated && unestimatedCount > 0 ? (
            <button
                className="border border-dashed border-warning/60 px-1.5 py-px text-meta text-warning transition-colors hover:bg-warning/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                onClick={onFilterUnestimated}
                type="button"
            >
                {t("sprints.unestimatedChip", { count: unestimatedCount })}
            </button>
        ) : null;
    const sizeLabel = formatSprintSizeLabel(t, tasks, {
        omitUnestimated: unestimatedChip !== null,
    });

    const sprintActions = (
        <>
            {isActive ? (
                <Link
                    className={cn(
                        buttonVariants({ size: "xs", variant: "outline" }),
                        "rounded-none"
                    )}
                    params={{ boardId, projectId, sprintId: sprint.id }}
                    to="/projects/$projectId/boards/$boardId/sprints/$sprintId"
                >
                    {t("sprints.showReport")}
                    <ArrowRight data-icon="inline-end" />
                </Link>
            ) : null}
            {canManage && sprint.state === "draft" ? (
                <motion.div
                    className="inline-flex"
                    transition={SPRING_PRESS}
                    whileHover={reduceMotion ? undefined : { x: 3, y: -1 }}
                    whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                >
                    <Button
                        className="rounded-none shadow-[2px_2px_0_0_color-mix(in_oklab,var(--primary)_45%,transparent)]"
                        onClick={() => setStartOpen(true)}
                        size="sm"
                        type="button"
                    >
                        <Play data-icon="inline-start" />
                        {t("sprints.start")}
                    </Button>
                </motion.div>
            ) : null}
            {canManage && isActive ? (
                <Button
                    className="rounded-none"
                    onClick={() => setCloseOpen(true)}
                    size="xs"
                    type="button"
                >
                    {t("sprints.close")}
                </Button>
            ) : null}
            {canManage ? (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        render={
                            <Button
                                aria-label={t("sprints.sprintActions")}
                                size="icon-xs"
                                type="button"
                                variant="ghost"
                            />
                        }
                    >
                        <MoreHorizontal className="size-3.5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        {sprint.state === "draft" &&
                        memberTasks.length === 0 ? (
                            <DropdownMenuItem
                                onClick={() => {
                                    void removeDraft
                                        .mutateAsync(sprint.id)
                                        .then(() =>
                                            toast.success(
                                                t("sprints.draftDeleted")
                                            )
                                        )
                                        .catch(() =>
                                            toast.error(
                                                t("sprints.draftDeleteFailed")
                                            )
                                        );
                                }}
                                variant="destructive"
                            >
                                {t("sprints.deleteDraft")}
                            </DropdownMenuItem>
                        ) : null}
                        {isActive ||
                        (sprint.state === "draft" && memberTasks.length > 0) ? (
                            <DropdownMenuItem
                                onClick={() => setCancelOpen(true)}
                                variant="destructive"
                            >
                                {t("sprints.cancel")}
                            </DropdownMenuItem>
                        ) : null}
                    </DropdownMenuContent>
                </DropdownMenu>
            ) : null}
        </>
    );

    return (
        <BacklogSectionShell
            accent={isActive ? "active" : "draft"}
            header={
                isActive ? (
                    <header>
                        <ActiveSprintLiveStrip
                            actions={sprintActions}
                            dateRange={dateRange}
                            headingId={sprintHeadingId(sprint.id)}
                            meta={unestimatedChip}
                            progress={progress}
                            sizeLabel={sizeLabel}
                            sprint={sprint}
                        />
                    </header>
                ) : (
                    <header className="flex min-w-0 flex-col gap-2 border-b border-border/80 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-4">
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-h3">{sprint.name}</h2>
                                <SprintStateBadge state={sprint.state} />
                                <span className="text-meta text-muted-foreground">
                                    {sizeLabel}
                                </span>
                                {unestimatedChip}
                            </div>
                            {sprint.goal ? (
                                <p className="mt-1 max-w-2xl text-ui text-muted-foreground">
                                    {sprint.goal}
                                </p>
                            ) : null}
                            {dateRange ? (
                                <p className="text-sm text-muted-foreground">
                                    {dateRange}
                                </p>
                            ) : null}
                        </div>
                        {sprintActions}
                    </header>
                )
            }
            id={isActive ? sprintSectionId(sprint.id) : undefined}
            labelledBy={isActive ? sprintHeadingId(sprint.id) : undefined}
        >
            <WindowedSprintTaskTable
                canManage={canManage}
                columns={columns}
                containerId={sprintDropId(sprint.id)}
                draggingTaskIds={draggingTaskIds}
                epicsById={epicsById}
                labels={labels}
                onEstimateChange={onEstimateChange}
                onOpenTask={onOpenTask}
                onRowSelectionChange={onRowSelectionChange}
                resetKey={resetKey}
                rowSelection={rowSelection}
                tasks={tasks}
            />
            {firstColumnId ? (
                <div className="border-t border-border/80 px-1">
                    <BacklogAddTask
                        boardId={boardId}
                        projectId={projectId}
                        sprintId={sprint.id}
                        status={firstColumnId}
                    />
                </div>
            ) : null}

            <StartSprintDialog
                boardId={boardId}
                onOpenChange={setStartOpen}
                open={startOpen}
                projectId={projectId}
                sprint={sprint}
                taskCount={memberTasks.length}
            />
            <CloseSprintDialog
                activeSprints={actives}
                boardId={boardId}
                columns={columns}
                draftSprints={drafts}
                onClosed={(closedSprintId) => {
                    void navigate({
                        params: {
                            boardId,
                            projectId,
                            sprintId: closedSprintId,
                        },
                        to: "/projects/$projectId/boards/$boardId/sprints/$sprintId",
                    });
                }}
                onOpenChange={setCloseOpen}
                open={closeOpen}
                projectId={projectId}
                sprint={sprint}
                tasks={memberTasks}
            />
            <CancelSprintDialog
                boardId={boardId}
                onOpenChange={setCancelOpen}
                open={cancelOpen}
                projectId={projectId}
                sprint={sprint}
            />
        </BacklogSectionShell>
    );
}
