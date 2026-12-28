import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProjectRepository } from "@/features/projects";
import type {
    MentionCandidate,
    TaskMentionCandidate,
} from "@/shared/ui/rich-text-editor";

import { useTaskPeekStore, useTasksUiStore } from "@/entities/task";
import { useBoardColumns, useProjectBoards } from "@/features/boards";
import {
    TaskCustomFieldsSection,
    TaskTypeChangeConfirmDialog,
} from "@/features/custom-fields/ui";
import { useProjectLabels } from "@/features/labels";
import {
    useProject,
    useProjectAccess,
    useProjectPeople,
} from "@/features/projects";
import { uploadTaskMedia } from "@/features/tasks/api/upload-task-media";
import { resolveTaskDetailsState } from "@/features/tasks/lib/resolve-task-details-state";
import { resolveTaskDrawerAccess } from "@/features/tasks/lib/resolve-task-drawer-access";
import { resolveTaskDrawerPlacement } from "@/features/tasks/lib/resolve-task-drawer-placement";
import { subtasksOf } from "@/features/tasks/lib/task-structure";
import { TASK_DESCRIPTION_MAX_LENGTH } from "@/features/tasks/model/constants";
import { useTaskDrawerPreferencesStore } from "@/features/tasks/model/task-drawer-preferences-store";
import { useProjectEpics } from "@/features/tasks/model/use-project-epics";
import { useSyncTaskUrl } from "@/features/tasks/model/use-sync-task-url";
import { useTaskArchiveActions } from "@/features/tasks/model/use-task-archive-actions";
import { useTaskBoardMove } from "@/features/tasks/model/use-task-board-move";
import { useTaskCopy } from "@/features/tasks/model/use-task-copy";
import { useTaskDetails } from "@/features/tasks/model/use-task-details";
import { useTaskDraft } from "@/features/tasks/model/use-task-draft";
import { useTaskDrawerTask } from "@/features/tasks/model/use-task-drawer-task";
import { useTaskSwap } from "@/features/tasks/model/use-task-swap";
import { useTaskTypeChange } from "@/features/tasks/model/use-task-type-change";
import { useUpdateTask } from "@/features/tasks/model/use-update-task";
import { TaskActivitySection } from "@/features/tasks/ui/task-activity-section";
import { TaskCommentsSection } from "@/features/tasks/ui/task-comments-section";
import { TaskDeleteDialog } from "@/features/tasks/ui/task-delete-dialog";
import { TaskDrawerArchiveActions } from "@/features/tasks/ui/task-drawer-archive-actions";
import { TaskDrawerBottomSnapWheel } from "@/features/tasks/ui/task-drawer-bottom-snap-wheel";
import { TaskDrawerFields } from "@/features/tasks/ui/task-drawer-fields";
import { TaskDrawerGithub } from "@/features/tasks/ui/task-drawer-github";
import { TaskDrawerHeader } from "@/features/tasks/ui/task-drawer-header";
import { TaskDrawerPeople } from "@/features/tasks/ui/task-drawer-people";
import { TaskDrawerSideEdgeHandle } from "@/features/tasks/ui/task-drawer-side-edge-handle";
import { TaskDrawerTitle } from "@/features/tasks/ui/task-drawer-title";
import { TaskEpicMembersSection } from "@/features/tasks/ui/task-epic-members-section";
import { TaskLinksSection } from "@/features/tasks/ui/task-links-section";
import { TaskMoveBoardDialog } from "@/features/tasks/ui/task-move-board-dialog";
import { TaskSubtasksSection } from "@/features/tasks/ui/task-subtasks-section";
import { Separator } from "@/shared";
import { cn } from "@/shared/lib/utils";
import { Drawer, DrawerContent } from "@/shared/shadcn/ui/drawer";

/** Mobile: bottom sheet (swipe down + snap). Desktop: same shell, two-column body at md+. */
const TASK_DRAWER_SNAP_POINTS = ["32rem", 0.92] as const;

/** Keys the browser scrolls with; " " is Space. */
const SCROLL_KEYS = new Set([
    " ",
    "ArrowDown",
    "ArrowUp",
    "End",
    "Home",
    "PageDown",
    "PageUp",
]);

type TaskDrawerProperties = {
    boardId: string;
    githubToken: null | string;
    /**
     * Task Peek: the drawer opens away from its Board (e.g. Notifications) and
     * offers "Open on board". Page-owned drawers leave this off.
     */
    peek?: boolean;
    projectId: string;
    /** The Project's Repositories (ADR 0035); `[]` when none is linked. */
    repositories: readonly ProjectRepository[];
};

/**
 * The Task drawer: which Task is open, its shell and the sections in it.
 * The hooks that hold a draft, a dialog or a running request are called here,
 * not in the sections: those mount again for every Task (`taskSwapEpoch`).
 */
export function TaskDrawer({
    boardId,
    githubToken,
    peek = false,
    projectId,
    repositories,
}: TaskDrawerProperties) {
    useSyncTaskUrl();
    const registerPageDrawer = useTaskPeekStore(
        (state) => state.registerPageDrawer
    );
    useEffect(() => {
        if (peek) return;
        return registerPageDrawer();
    }, [peek, registerPageDrawer]);
    const { t } = useTranslation("board");
    const drawerSide = useTaskDrawerPreferencesStore(
        (state) => state.drawerSide
    );
    const sideDrawerWidthPx = useTaskDrawerPreferencesStore(
        (state) => state.sideDrawerWidthPx
    );
    const setSideDrawerWidthPx = useTaskDrawerPreferencesStore(
        (state) => state.setSideDrawerWidthPx
    );
    const collapseLongDescription = useTaskDrawerPreferencesStore(
        (state) => state.collapseLongDescription
    );
    const drawerPlacement = resolveTaskDrawerPlacement(
        drawerSide,
        sideDrawerWidthPx,
        globalThis.window === undefined ? undefined : window.innerWidth
    );
    const [bottomSnapPoint, setBottomSnapPoint] = useState<number | string>(
        TASK_DRAWER_SNAP_POINTS[0]
    );
    const { columns } = useBoardColumns(projectId, boardId);
    const { labels } = useProjectLabels(projectId);
    const { archivedTasks, projectTasks, selectedTaskId, task, tasks } =
        useTaskDrawerTask({ boardId, projectId });
    const { updateTaskDetails, updateTaskStatus } = useUpdateTask(
        projectId,
        boardId
    );
    const { data: boards = [] } = useProjectBoards(projectId);
    const navigate = useNavigate();
    const { data: project } = useProject(projectId);
    const projectAccess = useProjectAccess(projectId);
    const people = useProjectPeople(projectId);
    const mentionCandidates = useMemo<MentionCandidate[]>(
        () => people.map((person) => ({ id: person.id, label: person.name })),
        [people]
    );
    const clearSelectedTask = useTasksUiStore(
        (state) => state.clearSelectedTask
    );

    // Lists carry no Description or Task Links (#426): loaded here by id.
    const taskDetailsQuery = useTaskDetails(projectId, task?.id);
    const taskDetails = taskDetailsQuery.data;
    const detailsState = resolveTaskDetailsState(taskDetailsQuery);
    const detailsLoaded = detailsState === "ready";
    const retryDetails = () => {
        void taskDetailsQuery.refetch();
    };
    const savedDescription = taskDetails?.description ?? "";
    const relatedTasks = useMemo(
        () => taskDetails?.relatedTasks ?? [],
        [taskDetails?.relatedTasks]
    );
    const isEpic = task?.type === "epic";
    const { epics, epicsById } = useProjectEpics(projectId);
    // Board + Project Tasks, for Subtask detection when converting to Epic.
    const structureTasks = useMemo(
        () => [...tasks, ...projectTasks],
        [projectTasks, tasks]
    );
    const taskMentionCandidates = useMemo<TaskMentionCandidate[]>(
        () =>
            projectTasks
                .filter((item) => item.id !== task?.id)
                .map((item) => ({ id: item.id, label: item.key })),
        [projectTasks, task?.id]
    );
    const currentBoard = boards.find((board) => board.id === task?.boardId);
    const movingSubtaskCount =
        task && task.parentId == undefined
            ? subtasksOf(task.id, tasks).filter(
                  (child) => child.archivedAt == undefined
              ).length
            : 0;
    const access = resolveTaskDrawerAccess({
        projectAccess,
        subtaskCount: movingSubtaskCount,
        task,
    });
    const { canEdit, isArchived } = access;

    const projectLabels = useMemo(
        () => labels.filter((label) => label.projectId === projectId),
        [labels, projectId]
    );

    const draft = useTaskDraft({
        canEdit,
        detailsLoaded,
        savedDescription,
        task,
        updateTaskDetails,
    });
    const { commitDescription, description } = draft;
    const {
        cancelTypeChange,
        confirmTypeChange,
        requestTypeChange,
        typeChange,
        typeChangeCheck,
    } = useTaskTypeChange({ description, projectId, task, updateTaskDetails });
    // The type change check needs the Description and every Custom field
    // value: until they load, a change would skip it.
    const canChangeType = canEdit && detailsLoaded && typeChangeCheck.ready;
    const selectedColumn = columns.find((column) => column.id === task?.status);
    const copy = useTaskCopy({
        boardId,
        boardName: currentBoard?.name,
        description,
        detailsLoaded,
        isArchived,
        projectId,
        projectLabels,
        projectSlug: project?.slug ?? projectId,
        projectTasks: projectTasks.length > 0 ? projectTasks : tasks,
        relatedTasks,
        statusColumn: selectedColumn,
        task,
        title: draft.title,
    });
    const archiveActions = useTaskArchiveActions({ boardId, projectId, task });
    const boardMove = useTaskBoardMove({
        boardId,
        boards,
        canMoveToSprint: access.canMoveToSprint,
        columns,
        projectId,
        task,
    });
    const { shouldAnimateTaskSwap, taskSwapDirection, taskSwapEpoch } =
        useTaskSwap({ archivedTasks, projectTasks, task, tasks });
    const [activityOpen, setActivityOpen] = useState(false);
    const drawerBodyReference = useRef<HTMLDivElement>(null);
    const drawerSurfaceWheelReference = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setActivityOpen(false);
        setBottomSnapPoint(TASK_DRAWER_SNAP_POINTS[0]);
        const drawerBody = drawerBodyReference.current;
        drawerBody?.scrollTo({ top: 0 });
        // Opening another Task from inside the drawer removes the clicked
        // link; Firefox then leaves the focus on the page, outside the drawer.
        if (document.activeElement === document.body) {
            drawerBody
                ?.closest<HTMLElement>('[data-slot="drawer-popup"]')
                ?.focus({ preventScroll: true });
        }
    }, [task?.id]);

    const handleOpenOnBoard = async () => {
        if (!task) return;
        const { boardId: taskBoardId, key } = task;
        await commitDescription();
        clearSelectedTask();
        // `?task=` reopens the drawer on the Board (shared-link path).
        await navigate({
            params: { boardId: taskBoardId, projectId },
            search: { task: key },
            to: "/projects/$projectId/boards/$boardId",
        });
    };

    const drawerHeader = task ? (
        <TaskDrawerHeader
            boardName={currentBoard?.name}
            isArchived={isArchived}
            onOpenOnBoard={() => {
                void handleOpenOnBoard();
            }}
            peek={peek}
            projectName={project?.name}
            task={task}
        />
    ) : null;

    return (
        <>
            <Drawer
                onOpenChange={(open) => {
                    if (!open) {
                        const selectedIsOnThisBoard = Boolean(
                            selectedTaskId && task
                        );
                        void (async () => {
                            await commitDescription();
                            if (selectedIsOnThisBoard || !selectedTaskId) {
                                clearSelectedTask();
                            }
                        })();
                    }
                }}
                onSnapPointChange={(point) => {
                    if (point != undefined) setBottomSnapPoint(point);
                }}
                open={Boolean(task)}
                showSwipeHandle={!drawerPlacement.isSide}
                snapPoint={
                    drawerPlacement.useSnapPoints ? bottomSnapPoint : undefined
                }
                snapPoints={
                    drawerPlacement.useSnapPoints
                        ? [...TASK_DRAWER_SNAP_POINTS]
                        : undefined
                }
                swipeDirection={drawerPlacement.swipeDirection}
            >
                <DrawerContent
                    className={drawerPlacement.contentClassName}
                    // On open and after a click on plain text the popup has
                    // the focus, but the body inside it scrolls: hand it over
                    // as a scroll key goes down, and the browser scrolls. Not
                    // on focus: that drops a text selection being made in the
                    // header and makes Tab skip the header's buttons.
                    onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (!SCROLL_KEYS.has(event.key)) return;
                        drawerBodyReference.current?.focus({
                            preventScroll: true,
                        });
                    }}
                    style={drawerPlacement.contentStyle}
                >
                    {task ? (
                        <div
                            className={cn(
                                "relative flex min-h-0 flex-1",
                                drawerPlacement.isSide
                                    ? "flex-row gap-3"
                                    : "flex-col",
                                shouldAnimateTaskSwap &&
                                    "animate-in fade-in-0 duration-300 motion-reduce:animate-none",
                                shouldAnimateTaskSwap &&
                                    (taskSwapDirection === "back"
                                        ? "slide-in-from-left-4"
                                        : "slide-in-from-right-4")
                            )}
                            key={`${task.id}-${taskSwapEpoch}`}
                            ref={drawerSurfaceWheelReference}
                        >
                            {drawerPlacement.isSide &&
                            drawerSide === "right" ? (
                                <TaskDrawerSideEdgeHandle
                                    additionalWheelTargets={[
                                        drawerSurfaceWheelReference,
                                    ]}
                                    onClose={clearSelectedTask}
                                    onWidthChange={setSideDrawerWidthPx}
                                    side={drawerSide}
                                    widthPx={sideDrawerWidthPx}
                                />
                            ) : null}
                            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                                {drawerPlacement.useSnapPoints ? (
                                    <TaskDrawerBottomSnapWheel
                                        activeSnapPoint={bottomSnapPoint}
                                        additionalWheelTargets={[
                                            drawerSurfaceWheelReference,
                                        ]}
                                        onClose={clearSelectedTask}
                                        onSnapPointChange={setBottomSnapPoint}
                                        snapPoints={TASK_DRAWER_SNAP_POINTS}
                                    >
                                        {drawerHeader}
                                    </TaskDrawerBottomSnapWheel>
                                ) : (
                                    drawerHeader
                                )}

                                <div
                                    className="@container/task-drawer scrollbar-board min-h-0 w-full min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-8 outline-none"
                                    data-testid="task-drawer-body"
                                    ref={drawerBodyReference}
                                    tabIndex={-1}
                                >
                                    <div className="mx-auto grid w-full min-w-0 max-w-7xl grid-cols-1 gap-6 @3xl/task-drawer:grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)] @3xl/task-drawer:items-stretch @3xl/task-drawer:gap-8">
                                        {/* Title and Description */}
                                        <div className="flex min-w-0 flex-col gap-6">
                                            <TaskDrawerTitle
                                                canEdit={canEdit}
                                                copy={copy}
                                                detailsLoaded={detailsLoaded}
                                                draft={draft}
                                            />

                                            <TaskCustomFieldsSection
                                                canEdit={canEdit}
                                                description={{
                                                    collapseEnabled:
                                                        collapseLongDescription,
                                                    dirty: draft.descriptionDirty,
                                                    editorReference:
                                                        draft.descriptionEditorReference,
                                                    loadState: detailsState,
                                                    maxLength:
                                                        TASK_DESCRIPTION_MAX_LENGTH,
                                                    mentionCandidates: canEdit
                                                        ? mentionCandidates
                                                        : undefined,
                                                    onBlur: () => {
                                                        void commitDescription();
                                                    },
                                                    onChange:
                                                        draft.changeDescription,
                                                    onRetry: retryDetails,
                                                    onTaskMentionClick: (
                                                        taskId
                                                    ) => {
                                                        void draft.openMentionedTask(
                                                            taskId
                                                        );
                                                    },
                                                    onUploadImage: canEdit
                                                        ? (file) =>
                                                              uploadTaskMedia(
                                                                  file,
                                                                  task.id
                                                              )
                                                        : undefined,
                                                    placeholder: t(
                                                        "fields.descriptionPlaceholder"
                                                    ),
                                                    // Read-only until the saved
                                                    // Description loads, so an edit
                                                    // cannot replace text not yet seen.
                                                    readOnly:
                                                        !canEdit ||
                                                        !detailsLoaded,
                                                    taskMentionCandidates:
                                                        canEdit
                                                            ? taskMentionCandidates
                                                            : undefined,
                                                    value: description,
                                                }}
                                                onDraftChange={
                                                    typeChangeCheck.onDraftChange
                                                }
                                                projectId={projectId}
                                                taskId={task.id}
                                                taskType={task.type}
                                            />

                                            {isEpic ? (
                                                <TaskEpicMembersSection
                                                    boardId={boardId}
                                                    canCreate={
                                                        access.canCreateTasks
                                                    }
                                                    canEdit={canEdit}
                                                    epic={task}
                                                    projectId={projectId}
                                                />
                                            ) : (
                                                <TaskSubtasksSection
                                                    boardId={boardId}
                                                    canAdd={
                                                        access.canAddSubtask
                                                    }
                                                    canRemoveParent={
                                                        access.canRemoveParent
                                                    }
                                                    canSetParent={
                                                        access.canSetParent
                                                    }
                                                    projectId={projectId}
                                                    task={task}
                                                />
                                            )}

                                            <TaskLinksSection
                                                boardId={boardId}
                                                canEdit={canEdit}
                                                detailsState={detailsState}
                                                onRetryDetails={retryDetails}
                                                projectId={projectId}
                                                relatedTasks={relatedTasks}
                                                task={task}
                                            />

                                            <TaskCommentsSection
                                                projectId={projectId}
                                                readOnly={isArchived}
                                                taskId={task.id}
                                            />

                                            <TaskActivitySection
                                                onOpenChange={setActivityOpen}
                                                open={activityOpen}
                                                taskId={task.id}
                                            />
                                        </div>
                                        <Separator
                                            className="hidden @3xl/task-drawer:block"
                                            orientation="vertical"
                                        />
                                        <div className="flex min-w-0 flex-col gap-5">
                                            <TaskDrawerFields
                                                access={access}
                                                boardMove={boardMove}
                                                boardName={currentBoard?.name}
                                                boards={boards}
                                                canChangeType={canChangeType}
                                                columns={columns}
                                                epicsById={epicsById}
                                                onTypeChange={requestTypeChange}
                                                statusColumn={selectedColumn}
                                                structureTasks={structureTasks}
                                                task={task}
                                                updateTaskDetails={
                                                    updateTaskDetails
                                                }
                                                updateTaskStatus={
                                                    updateTaskStatus
                                                }
                                            />
                                            <TaskDrawerPeople
                                                access={access}
                                                epics={epics}
                                                epicsById={epicsById}
                                                projectId={projectId}
                                                projectLabels={projectLabels}
                                                task={task}
                                                updateTaskDetails={
                                                    updateTaskDetails
                                                }
                                            />
                                            {isEpic ? undefined : (
                                                <TaskDrawerGithub
                                                    canEdit={canEdit}
                                                    currentBoard={currentBoard}
                                                    githubToken={githubToken}
                                                    isArchived={isArchived}
                                                    projectId={projectId}
                                                    repositories={repositories}
                                                    task={task}
                                                    updateTaskDetails={
                                                        updateTaskDetails
                                                    }
                                                />
                                            )}
                                            <TaskDrawerArchiveActions
                                                archiveActions={archiveActions}
                                                canDelete={access.canDelete}
                                                isArchived={isArchived}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {drawerPlacement.isSide && drawerSide === "left" ? (
                                <TaskDrawerSideEdgeHandle
                                    additionalWheelTargets={[
                                        drawerSurfaceWheelReference,
                                    ]}
                                    onClose={clearSelectedTask}
                                    onWidthChange={setSideDrawerWidthPx}
                                    side={drawerSide}
                                    widthPx={sideDrawerWidthPx}
                                />
                            ) : null}
                        </div>
                    ) : undefined}
                </DrawerContent>
            </Drawer>

            <TaskTypeChangeConfirmDialog
                onCancel={cancelTypeChange}
                onConfirm={confirmTypeChange}
                open={typeChange.open}
                request={typeChange.request}
            />
            <TaskDeleteDialog archiveActions={archiveActions} />
            <TaskMoveBoardDialog
                boardMove={boardMove}
                canMoveToSprint={access.canMoveToSprint}
                movingSubtaskCount={movingSubtaskCount}
                task={task}
            />
        </>
    );
}
