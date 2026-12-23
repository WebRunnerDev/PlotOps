import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";
import type { CSSProperties } from "react";

import { useTranslation } from "react-i18next";

import type { Task, TaskEstimate } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";

import { BACKLOG_DROP_ID } from "@/features/sprints/lib/backlog-drop-target";
import { formatSprintSizeLabel } from "@/features/sprints/lib/format-sprint-size-label";
import { BacklogAddTask } from "@/features/sprints/ui/backlog-add-task";
import { BacklogSectionShell } from "@/features/sprints/ui/backlog-section-shell";
import { WindowedSprintTaskTable } from "@/features/sprints/ui/windowed-sprint-task-table";

type BacklogPoolSectionProperties = {
    backlogTasks: Task[];
    boardId: string;
    canManage: boolean;
    columns: BoardColumn[];
    draggingTaskIds: string[];
    epicsById: Parameters<typeof WindowedSprintTaskTable>[0]["epicsById"];
    firstColumnId?: string;
    labels: Parameters<typeof WindowedSprintTaskTable>[0]["labels"];
    onEstimateChange?: (taskId: string, estimate: null | TaskEstimate) => void;
    onOpenTask: (taskId: string) => void;
    onRowSelectionChange: OnChangeFn<RowSelectionState>;
    projectId: string;
    resetKey: string;
    rowSelection: RowSelectionState;
    style?: CSSProperties;
};

/** The Backlog itself: Tasks that are in no Sprint. */
export function BacklogPoolSection({
    backlogTasks,
    boardId,
    canManage,
    columns,
    draggingTaskIds,
    epicsById,
    firstColumnId,
    labels,
    onEstimateChange,
    onOpenTask,
    onRowSelectionChange,
    projectId,
    resetKey,
    rowSelection,
    style,
}: BacklogPoolSectionProperties) {
    const { t } = useTranslation("board");
    return (
        <BacklogSectionShell
            accent="pool"
            className="motion-reveal"
            header={
                <header className="flex min-w-0 flex-col gap-1 border-b border-border/80 px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h2 className="text-h3">{t("sprints.backlog")}</h2>
                        <p className="text-meta text-muted-foreground">
                            {formatSprintSizeLabel(t, backlogTasks)}
                        </p>
                    </div>
                    <p className="text-ui text-muted-foreground">
                        {t("sprints.backlogPoolDescription")}
                    </p>
                </header>
            }
            style={style}
        >
            <WindowedSprintTaskTable
                canManage={canManage}
                columns={columns}
                containerId={BACKLOG_DROP_ID}
                draggingTaskIds={draggingTaskIds}
                epicsById={epicsById}
                labels={labels}
                onEstimateChange={onEstimateChange}
                onOpenTask={onOpenTask}
                onRowSelectionChange={onRowSelectionChange}
                resetKey={resetKey}
                rowSelection={rowSelection}
                tasks={backlogTasks}
            />
            {firstColumnId ? (
                <div className="border-t border-border/80 px-1">
                    <BacklogAddTask
                        boardId={boardId}
                        projectId={projectId}
                        sprintId={null}
                        status={firstColumnId}
                    />
                </div>
            ) : null}
        </BacklogSectionShell>
    );
}
