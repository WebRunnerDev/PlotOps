import type {
    CollisionDetection,
    DragEndEvent,
    DragStartEvent,
} from "@dnd-kit/core";

import {
    closestCenter,
    DndContext,
    PointerSensor,
    pointerWithin,
    rectIntersection,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { EpicColor, Task, TaskEstimate } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { Sprint } from "@/features/sprints/model/types";

import { useTasksUiStore } from "@/entities/task";
import { useProjectLabels } from "@/features/labels";
import { backlogDragNames } from "@/features/sprints/lib/backlog-drag-names";
import {
    isBacklogDropTargetId,
    parseDropTarget,
    parseEpicDropTarget,
} from "@/features/sprints/lib/backlog-drop-target";
import { sortBySprintPosition } from "@/features/sprints/lib/sort-by-sprint-position";
import { useAutoScrollDeadZone } from "@/features/sprints/model/use-auto-scroll-dead-zone";
import { useBacklogFilters } from "@/features/sprints/model/use-backlog-filters";
import { useBacklogMoves } from "@/features/sprints/model/use-backlog-moves";
import {
    type BacklogTaskDragData,
    focusBacklogTaskHandle,
} from "@/features/sprints/model/use-backlog-task-drag";
import { ActiveSprintJumpNav } from "@/features/sprints/ui/active-sprint-jump-nav";
import { BacklogDragOverlay } from "@/features/sprints/ui/backlog-drag-overlay";
import {
    BacklogEpicFilterBar,
    BacklogEpicsPanel,
} from "@/features/sprints/ui/backlog-epics-panel";
import { BacklogPoolSection } from "@/features/sprints/ui/backlog-pool-section";
import { BacklogSprintSection } from "@/features/sprints/ui/backlog-sprint-section";
import { BACKLOG_KEYBOARD_DRAG_HINT_ID } from "@/features/sprints/ui/sprint-task-table";
import {
    useCreateTask,
    useProjectEpics,
    useUpdateTask,
} from "@/features/tasks";
import {
    dragAnnouncements,
    dropTargetKeyboardCoordinates,
    HandleKeyboardSensor,
    KEYBOARD_DRAG_CODES,
    useDragAnnouncementMemory,
} from "@/shared/lib/keyboard-drag";

const backlogCollisionDetection: CollisionDetection = (collisionArguments) => {
    const dropContainers = collisionArguments.droppableContainers.filter(
        (container) => isBacklogDropTargetId(container.id)
    );
    const scoped = {
        ...collisionArguments,
        droppableContainers: dropContainers,
    };
    // A keyboard drag has no pointer: the target its rect covers most, where
    // the arrow keys put it (TASK-255).
    const pointerHits = collisionArguments.pointerCoordinates
        ? pointerWithin(scoped)
        : rectIntersection(scoped);
    if (pointerHits.length > 0) return pointerHits;
    return closestCenter(scoped);
};

/** Arrow keys move a keyboard drag between Sprints, the Backlog and Epics. */
const backlogKeyboardCoordinates = dropTargetKeyboardCoordinates((container) =>
    isBacklogDropTargetId(container.id)
);

type BacklogPlannerProperties = {
    actives: Sprint[];
    backlogFilters: ReturnType<typeof useBacklogFilters>;
    backlogMoves: ReturnType<typeof useBacklogMoves>;
    boardId: string;
    canManage: boolean;
    columns: BoardColumn[];
    drafts: Sprint[];
    pastSprintCount: number;
    planningSprints: Sprint[];
    projectId: string;
    /** Every Task of the Board but Epics, past the filters too. */
    tasks: Task[];
};

/**
 * Epics beside the planned Sprints and the Backlog, with the drag between
 * them: a Task dropped on a section moves there, on an Epic joins it.
 */
export function BacklogPlanner({
    actives,
    backlogFilters,
    backlogMoves,
    boardId,
    canManage,
    columns,
    drafts,
    pastSprintCount,
    planningSprints,
    projectId,
    tasks,
}: BacklogPlannerProperties) {
    const { t } = useTranslation("board");
    const reduceMotion = useReducedMotion();
    const { labels } = useProjectLabels(projectId);
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const { createTask } = useCreateTask(projectId, boardId);
    const { updateTaskDetails } = useUpdateTask(projectId, boardId);
    const { epics, epicsById } = useProjectEpics(projectId);
    const {
        backlogTasks,
        boardSort,
        filters,
        filtersActive,
        handleClearEpicFilter,
        handleToggleEpicFilter,
        listWindowResetKey,
        setOnlyUnestimated,
        visibleTasks,
    } = backlogFilters;
    const { handleAddToEpic, handleMoveMany, rowSelection, setRowSelection } =
        backlogMoves;
    const [draggingTasks, setDraggingTasks] = useState<Task[]>([]);
    const autoScrollDeadZone = useAutoScrollDeadZone();
    // A row dropped from the keyboard into another Sprint: its title gets
    // focus back once the row shows up there (TASK-255).
    const refocusAfterMove = useRef<
        undefined | { sprintId: null | string; taskId: string }
    >(undefined);
    const draggingTaskIds = draggingTasks.map((task) => task.id);
    const firstColumnId = columns[0]?.id;

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 6 },
        }),
        useSensor(HandleKeyboardSensor, {
            coordinateGetter: backlogKeyboardCoordinates,
            keyboardCodes: KEYBOARD_DRAG_CODES,
        })
    );
    const announcementMemory = useDragAnnouncementMemory();
    const keyboardDragHint = t("dnd.backlogInstructions");
    const accessibility = {
        announcements: dragAnnouncements({
            countOf: (active) =>
                (active.data.current as BacklogTaskDragData | undefined)
                    ?.taskIds.length ?? 1,
            homeOf: (active) =>
                (active.data.current as BacklogTaskDragData | undefined)
                    ?.sourceContainerId,
            memory: announcementMemory,
            ...backlogDragNames({
                epics: epicsById,
                sprints: planningSprints,
                t,
                tasks,
            }),
            t,
        }),
        screenReaderInstructions: { draggable: keyboardDragHint },
    };

    const projectLabels = useMemo(
        () => labels.filter((label) => label.projectId === projectId),
        [labels, projectId]
    );

    const tasksBySprint = useMemo(() => {
        const map = new Map<string, Task[]>();
        for (const sprint of planningSprints) {
            const group = visibleTasks.filter(
                (task) => task.sprintId === sprint.id
            );
            map.set(
                sprint.id,
                boardSort.field === "manual"
                    ? sortBySprintPosition(group)
                    : group
            );
        }
        return map;
    }, [boardSort.field, planningSprints, visibleTasks]);

    useEffect(() => {
        const pending = refocusAfterMove.current;
        if (!pending) return;
        const task = tasks.find((item) => item.id === pending.taskId);
        if ((task?.sprintId ?? null) !== pending.sprintId) return;
        refocusAfterMove.current = undefined;
        focusBacklogTaskHandle(pending.taskId);
    }, [tasks]);

    const handleCreateEpic = async (title: string, color: EpicColor) => {
        if (!firstColumnId) return;
        try {
            const epic = await createTask(firstColumnId, title, {
                epicColor: color,
                taskType: "epic",
            });
            toast.success(t("epics.created", { key: epic.key }));
        } catch {
            toast.error(t("epics.createFailed"));
        }
    };

    const handleDragStart = (event: DragStartEvent) => {
        const data = event.active.data.current as
            BacklogTaskDragData | undefined;
        if (data?.type !== "backlog-task") return;
        autoScrollDeadZone.reset();
        refocusAfterMove.current = undefined;
        const moved: Task[] = [];
        for (const id of data.taskIds) {
            const task = tasks.find((item) => item.id === id);
            if (task) moved.push(task);
        }
        setDraggingTasks(moved);
    };

    const handleDragEnd = (event: DragEndEvent) => {
        const data = event.active.data.current as
            BacklogTaskDragData | undefined;
        setDraggingTasks([]);
        autoScrollDeadZone.reset();
        if (data?.type !== "backlog-task") return;

        const epicTargetId = parseEpicDropTarget(event.over?.id);
        if (epicTargetId) {
            handleAddToEpic(data.taskIds, epicTargetId);
            return;
        }

        const target = parseDropTarget(event.over?.id);
        if (!target) return;
        if (data.sourceContainerId === event.over?.id) return;

        if (event.activatorEvent instanceof KeyboardEvent) {
            refocusAfterMove.current = {
                sprintId: target.sprintId,
                taskId: data.taskId,
            };
        }
        void handleMoveMany(data.taskIds, target.sprintId);
    };

    const handleDragCancel = () => {
        setDraggingTasks([]);
        autoScrollDeadZone.reset();
    };

    const handleEstimateChange = canManage
        ? (taskId: string, estimate: null | TaskEstimate) => {
              updateTaskDetails(taskId, { estimate });
          }
        : undefined;

    return (
        <DndContext
            accessibility={accessibility}
            autoScroll={autoScrollDeadZone.autoScroll}
            collisionDetection={backlogCollisionDetection}
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
            onDragMove={autoScrollDeadZone.onDragMove}
            onDragStart={handleDragStart}
            sensors={sensors}
        >
            {/* From xl the Epics panel is a sidebar beside the Sprints, as in Jira (BUG-311). */}
            <div className="relative flex flex-col gap-5 sm:gap-6 xl:grid xl:grid-cols-[16rem_minmax(0,1fr)] xl:items-start">
                <div className="motion-reveal [animation-delay:100ms] xl:sticky xl:top-16">
                    <BacklogEpicsPanel
                        canCreate={Boolean(firstColumnId)}
                        canManage={canManage}
                        epics={epics}
                        onClearEpicFilter={handleClearEpicFilter}
                        onCreateEpic={handleCreateEpic}
                        onOpenEpic={selectTask}
                        onToggleEpicFilter={handleToggleEpicFilter}
                        selectedEpicIds={filters.epicIds ?? []}
                    />
                </div>
                <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
                    <BacklogEpicFilterBar
                        epicsById={epicsById}
                        onClear={handleClearEpicFilter}
                        onToggle={handleToggleEpicFilter}
                        selectedEpicIds={filters.epicIds ?? []}
                    />
                    {filtersActive && visibleTasks.length === 0 ? null : (
                        <>
                            {actives.length > 1 ? (
                                <ActiveSprintJumpNav
                                    reduceMotion={Boolean(reduceMotion)}
                                    sprints={actives}
                                />
                            ) : null}
                            {planningSprints.map((sprint, index) => (
                                <div
                                    className="motion-reveal"
                                    key={sprint.id}
                                    style={{
                                        animationDelay: `${120 + index * 80}ms`,
                                    }}
                                >
                                    <BacklogSprintSection
                                        actives={actives}
                                        allTasks={tasks}
                                        boardId={boardId}
                                        canManage={canManage}
                                        columns={columns}
                                        drafts={drafts}
                                        draggingTaskIds={draggingTaskIds}
                                        firstColumnId={firstColumnId}
                                        labels={projectLabels}
                                        onEstimateChange={handleEstimateChange}
                                        onFilterUnestimated={
                                            canManage
                                                ? () => {
                                                      setOnlyUnestimated(true);
                                                  }
                                                : undefined
                                        }
                                        onOpenTask={selectTask}
                                        onRowSelectionChange={setRowSelection}
                                        projectId={projectId}
                                        resetKey={listWindowResetKey}
                                        rowSelection={rowSelection}
                                        sprint={sprint}
                                        tasks={
                                            tasksBySprint.get(sprint.id) ?? []
                                        }
                                    />
                                </div>
                            ))}

                            <BacklogPoolSection
                                backlogTasks={backlogTasks}
                                boardId={boardId}
                                canManage={canManage}
                                columns={columns}
                                draggingTaskIds={draggingTaskIds}
                                epicsById={epicsById}
                                firstColumnId={firstColumnId}
                                labels={projectLabels}
                                onEstimateChange={handleEstimateChange}
                                onOpenTask={selectTask}
                                onRowSelectionChange={setRowSelection}
                                projectId={projectId}
                                resetKey={listWindowResetKey}
                                rowSelection={rowSelection}
                                style={{
                                    animationDelay: `${120 + planningSprints.length * 80}ms`,
                                }}
                            />

                            {pastSprintCount > 0 ? (
                                <Link
                                    className="group flex min-w-0 items-center justify-between gap-3 border border-dashed border-border px-4 py-3 text-ui text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                                    params={{ boardId, projectId }}
                                    to="/projects/$projectId/boards/$boardId/sprints"
                                >
                                    <span>
                                        {t("sprints.historyMovedHint", {
                                            count: pastSprintCount,
                                        })}
                                    </span>
                                    <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                                </Link>
                            ) : null}
                        </>
                    )}
                </div>
            </div>

            <BacklogDragOverlay draggingTasks={draggingTasks} />
            {/* What a row's title button reads out for keyboard drag. */}
            {canManage ? (
                <p hidden id={BACKLOG_KEYBOARD_DRAG_HINT_ID}>
                    {keyboardDragHint}
                </p>
            ) : null}
        </DndContext>
    );
}
