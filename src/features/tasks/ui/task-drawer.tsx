import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
    Archive,
    CalendarIcon,
    Check,
    Copy,
    RotateCcw,
    Share2,
    SquareKanban,
    Trash2,
    XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { enUS, ru } from "react-day-picker/locale";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { TaskPriority, TaskStatus, TaskType } from "@/entities/task";
import type { ProjectRepository } from "@/features/projects";
import type { GitLinkRepository } from "@/features/tasks/lib/task-git-links";
import type {
    MentionCandidate,
    RichTextEditorHandle,
    TaskMentionCandidate,
} from "@/shared/ui/rich-text-editor";

import { columnDisplayName } from "@/entities/board-column";
import {
    TASK_ESTIMATE_VALUES,
    useTaskPeekStore,
    useTasksUiStore,
} from "@/entities/task";
import {
    type BoardColumn,
    useBoardColumns,
    useProjectBoards,
} from "@/features/boards";
import { resolveBoardsProvider } from "@/features/boards";
import {
    customFieldDisplayName,
    useProjectCustomFields,
    useTaskCustomFieldValues,
    useTaskTypeChangeCheck,
} from "@/features/custom-fields";
import {
    TaskCustomFieldsSection,
    TaskTypeChangeConfirmDialog,
    type TaskTypeChangeRequest,
} from "@/features/custom-fields/ui";
import { canFetchTaskGitTab } from "@/features/git-integration";
import { TaskGitTab } from "@/features/git-integration/ui";
import { isGuest } from "@/features/guest-mode";
import { useProjectLabels } from "@/features/labels";
import { TaskLabelsField } from "@/features/labels/ui";
import { TaskWatchersList } from "@/features/notifications/ui";
import {
    useProject,
    useProjectAccess,
    useProjectPeople,
} from "@/features/projects";
import { uploadTaskMedia } from "@/features/tasks/api/upload-task-media";
import { buildTaskShareUrl } from "@/features/tasks/lib/build-task-share-url";
import { isSharedBranch } from "@/features/tasks/lib/format-branch";
import {
    formatDeadlineLong,
    parseIsoDate,
    toIsoDate,
} from "@/features/tasks/lib/format-deadline";
import {
    buildTaskCopySections,
    formatTaskCopyHtml,
    formatTaskCopyRelatedTaskLines,
    formatTaskCopySubtaskLines,
    formatTaskCopyText,
    type TaskCopySection,
} from "@/features/tasks/lib/format-task-copy-text";
import { remapTaskStatusForBoard } from "@/features/tasks/lib/remap-task-status-for-board";
import { resolveCachedTaskBoardId } from "@/features/tasks/lib/resolve-cached-task-board-id";
import { resolveDescriptionCommit } from "@/features/tasks/lib/resolve-description-commit";
import { resolveTaskDetailsState } from "@/features/tasks/lib/resolve-task-details-state";
import { resolveTaskDrawerPlacement } from "@/features/tasks/lib/resolve-task-drawer-placement";
import { gitTabRepositories } from "@/features/tasks/lib/task-git-links";
import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
    subtaskLeftBehindFromError,
    subtasksOf,
    taskDoneRefusalFromError,
} from "@/features/tasks/lib/task-structure";
import { toastTaskDoneRefusal } from "@/features/tasks/lib/toast-task-done-refusal";
import {
    TASK_DESCRIPTION_MAX_LENGTH,
    TASK_PRIORITIES,
    TASK_TITLE_MAX_LENGTH,
} from "@/features/tasks/model/constants";
import { loadMoveTargetColumns } from "@/features/tasks/model/load-move-target-columns";
import { resolveTaskSwapAnimation } from "@/features/tasks/model/resolve-task-swap-animation";
import { useTaskDrawerPreferencesStore } from "@/features/tasks/model/task-drawer-preferences-store";
import { useTaskSprintsPort } from "@/features/tasks/model/task-sprints-port";
import { useArchivedTasks } from "@/features/tasks/model/use-archived-tasks";
import { useBoardTasks } from "@/features/tasks/model/use-board-tasks";
import { useProjectEpics } from "@/features/tasks/model/use-project-epics";
import { useProjectTasks } from "@/features/tasks/model/use-project-tasks";
import { useSyncTaskUrl } from "@/features/tasks/model/use-sync-task-url";
import { useTaskDetails } from "@/features/tasks/model/use-task-details";
import { GithubTaskMeta } from "@/features/tasks/ui/github-task-meta";
import { TaskActivitySection } from "@/features/tasks/ui/task-activity-section";
import { TaskCommentsSection } from "@/features/tasks/ui/task-comments-section";
import { TaskDrawerBottomSnapWheel } from "@/features/tasks/ui/task-drawer-bottom-snap-wheel";
import { TaskDrawerSideEdgeHandle } from "@/features/tasks/ui/task-drawer-side-edge-handle";
import {
    EpicColorField,
    TaskEpicField,
    TaskTypeField,
} from "@/features/tasks/ui/task-epic-fields";
import { TaskEpicMembersSection } from "@/features/tasks/ui/task-epic-members-section";
import { TaskGithubPanel } from "@/features/tasks/ui/task-github-panel";
import { TaskLinksSection } from "@/features/tasks/ui/task-links-section";
import { TaskMemberField } from "@/features/tasks/ui/task-member-field";
import { TaskSubtasksSection } from "@/features/tasks/ui/task-subtasks-section";
import { Separator } from "@/shared";
import { appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/shadcn/ui/alert-dialog";
import { Button } from "@/shared/shadcn/ui/button";
import { Calendar } from "@/shared/shadcn/ui/calendar";
import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
} from "@/shared/shadcn/ui/combobox";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "@/shared/shadcn/ui/drawer";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/shared/shadcn/ui/popover";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";
import { Textarea } from "@/shared/shadcn/ui/textarea";
import { copyRichTextToClipboard } from "@/shared/ui/rich-text-editor/copy-rich-text";

/** Mobile: bottom sheet (swipe down + snap). Desktop: same shell, two-column body at md+. */
const TASK_DRAWER_SNAP_POINTS = ["32rem", 0.92] as const;
const PRIORITY_NONE = "__none__";
const ESTIMATE_NONE = "__none__";
const FIELD_LABEL_CLASS =
    "text-meta font-medium tracking-[0.06em] text-muted-foreground";
const FIELD_CONTROL_CLASS =
    "w-full min-w-0 overflow-hidden rounded-none font-mono text-code";
const DRAWER_ACTION_CLASS =
    "rounded-none transition-colors duration-150 ease-[var(--ease-out-quart)] hover:bg-primary/10 hover:text-primary";

type MoveBoardTarget = {
    boardId: string;
    boardName: string;
    columnId: TaskStatus;
    columns: BoardColumn[];
    /** Draft/Active Sprint on the target Board; null → Backlog. */
    sprintId: null | string;
};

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
    const isGuestSessionActive = isGuest();
    const queryClient = useQueryClient();
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const drawerSide = useTaskDrawerPreferencesStore(
        (state) => state.drawerSide
    );
    const sideDrawerWidthPx = useTaskDrawerPreferencesStore(
        (state) => state.sideDrawerWidthPx
    );
    const setSideDrawerWidthPx = useTaskDrawerPreferencesStore(
        (state) => state.setSideDrawerWidthPx
    );
    const copyIncludeTaskKey = useTaskDrawerPreferencesStore(
        (state) => state.copyIncludeTaskKey
    );
    const copyIncludeTaskType = useTaskDrawerPreferencesStore(
        (state) => state.copyIncludeTaskType
    );
    const copyMetadataFields = useTaskDrawerPreferencesStore(
        (state) => state.copyMetadataFields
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
    const sprintsPort = useTaskSprintsPort();
    const { data: boardSprints = [] } = sprintsPort.useBoardSprints(boardId);
    const { labels } = useProjectLabels(projectId);
    const {
        archiveTask,
        deleteTask,
        isLoading: isBoardTasksLoading,
        moveTaskToOtherBoard,
        restoreTask,
        tasks,
        updateTaskDetails,
        updateTaskStatus,
    } = useBoardTasks(projectId, boardId);
    const { data: boards = [] } = useProjectBoards(projectId);
    const navigate = useNavigate();
    const { data: project } = useProject(projectId);
    const {
        canCreateTasks,
        canDeleteTasks,
        canEditEstimate,
        canEditTasks,
        canManageBoard,
        isSettled,
    } = useProjectAccess(projectId);
    const people = useProjectPeople(projectId);
    const mentionCandidates = useMemo<MentionCandidate[]>(
        () => people.map((person) => ({ id: person.id, label: person.name })),
        [people]
    );
    const clearSelectedTask = useTasksUiStore(
        (state) => state.clearSelectedTask
    );
    const selectTask = useTasksUiStore((state) => state.selectTask);

    const boardTask = tasks.find((item) => item.id === selectedTaskId);
    const lookupMissingOnBoard =
        Boolean(selectedTaskId) && !boardTask && !isBoardTasksLoading;
    const archivedQuery = useArchivedTasks(
        projectId,
        boardId,
        lookupMissingOnBoard
    );
    const archivedTasks = archivedQuery.data ?? [];
    const archivedTask = archivedTasks.find(
        (item) => item.id === selectedTaskId
    );
    const cachedOtherBoardId =
        selectedTaskId && lookupMissingOnBoard && !archivedTask
            ? resolveCachedTaskBoardId(queryClient, projectId, selectedTaskId)
            : undefined;
    const { data: projectTasks = [] } = useProjectTasks(
        projectId,
        lookupMissingOnBoard &&
            archivedQuery.isFetched &&
            !archivedTask &&
            !cachedOtherBoardId,
        { includeArchived: true }
    );
    const { data: mentionProjectTasks = [] } = useProjectTasks(
        projectId,
        Boolean(selectedTaskId)
    );
    const task = boardTask ?? archivedTask;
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
        () => [...tasks, ...mentionProjectTasks],
        [mentionProjectTasks, tasks]
    );
    const { fields: customFields } = useProjectCustomFields(projectId);
    const { valueByFieldId } = useTaskCustomFieldValues(task?.id ?? "");
    const typeChangeCheck = useTaskTypeChangeCheck({
        projectId,
        taskId: task?.id ?? "",
    });
    const taskMentionCandidates = useMemo<TaskMentionCandidate[]>(
        () =>
            mentionProjectTasks
                .filter((item) => item.id !== task?.id)
                .map((item) => ({ id: item.id, label: item.key })),
        [mentionProjectTasks, task?.id]
    );
    const currentBoard = boards.find((board) => board.id === task?.boardId);
    const gitRepositories = useMemo<GitLinkRepository[]>(
        () =>
            repositories.map((repository) => ({
                fullName: repository.github_full_name,
                id: repository.id,
            })),
        [repositories]
    );
    const baseBranchFor = (repositoryId: string): null | string => {
        if (!currentBoard?.isDevelopment) return null;
        const entry = currentBoard.repositoryBaseBranches.find(
            (item) => item.repositoryId === repositoryId
        );
        if (entry) return entry.baseBranch.trim() || null;
        // Single-repo view kept for Boards seeded before per-Repository rows.
        return gitRepositories.length === 1
            ? (currentBoard.baseBranch ?? null)
            : null;
    };
    const isArchived = Boolean(task?.archivedAt);
    const canEdit = isSettled && canEditTasks && !isArchived;
    // The type change check needs the Description and every Custom field
    // value: until they load, a change would skip it.
    const canChangeType = canEdit && detailsLoaded && typeChangeCheck.ready;
    const canSetEstimate = isSettled && canEditEstimate && !isArchived;
    const canDelete = isSettled && canDeleteTasks;
    const allowCreateLabels = isSettled && canManageBoard;
    const canChooseMoveSprint = isSettled && canManageBoard;
    const canAddSubtask = canEdit && task?.parentId == undefined;
    const movingSubtaskCount =
        task && task.parentId == undefined
            ? subtasksOf(task.id, tasks).filter(
                  (child) => child.archivedAt == undefined
              ).length
            : 0;
    const canSetParent =
        canEdit && task?.parentId == undefined && movingSubtaskCount === 0;
    const canRemoveParent =
        isSettled &&
        canCreateTasks &&
        !isArchived &&
        task?.parentId != undefined;

    const projectLabels = useMemo(
        () => labels.filter((label) => label.projectId === projectId),
        [labels, projectId]
    );

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [titleDirty, setTitleDirty] = useState(false);
    const [descriptionDirty, setDescriptionDirty] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<null | {
        id: string;
        key: string;
        title: string;
    }>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);
    const [isRestoring, setIsRestoring] = useState(false);
    const [moveTarget, setMoveTarget] = useState<MoveBoardTarget | null>(null);
    // The request outlives `open` so the dialog keeps its text while closing.
    const [typeChange, setTypeChange] = useState<{
        open: boolean;
        request?: TaskTypeChangeRequest;
    }>({ open: false });
    const [isMoving, setIsMoving] = useState(false);
    const [isLoadingMoveColumns, setIsLoadingMoveColumns] = useState(false);
    const { data: moveTargetSprints = [] } = sprintsPort.useBoardSprints(
        moveTarget?.boardId ?? ""
    );
    const movePlanningSprints = useMemo(
        () =>
            moveTargetSprints.filter(
                (sprint) =>
                    sprint.state === "draft" || sprint.state === "active"
            ),
        [moveTargetSprints]
    );
    const [activityOpen, setActivityOpen] = useState(false);
    const [copiedTaskText, setCopiedTaskText] = useState(false);
    const [copiedTaskLink, setCopiedTaskLink] = useState(false);
    const drawerBodyReference = useRef<HTMLDivElement>(null);
    const drawerSurfaceWheelReference = useRef<HTMLDivElement>(null);
    const descriptionEditorReference = useRef<RichTextEditorHandle>(null);
    /**
     * The person changed the Description since it was opened or last saved.
     * A ref, not state: a blur can commit in the same turn as the edit.
     */
    const descriptionEditedReference = useRef(false);
    const taskSwapEpoch = useTasksUiStore((state) => state.taskSwapEpoch);
    const taskSwapFromId = useTasksUiStore((state) => state.taskSwapFromId);
    const clearTaskSwap = useTasksUiStore((state) => state.clearTaskSwap);
    const swapFromTask =
        taskSwapFromId == undefined
            ? undefined
            : (tasks.find((item) => item.id === taskSwapFromId) ??
              archivedTasks.find((item) => item.id === taskSwapFromId) ??
              mentionProjectTasks.find((item) => item.id === taskSwapFromId));
    const {
        direction: taskSwapDirection,
        shouldAnimate: shouldAnimateTaskSwap,
    } = resolveTaskSwapAnimation({
        currentId: task?.id,
        currentParentId: task?.parentId,
        previousId: taskSwapFromId,
        previousParentId: swapFromTask?.parentId,
    });

    const selectedColumn = columns.find((column) => column.id === task?.status);
    const moveToColumn = moveTarget?.columns.find(
        (column) => column.id === moveTarget.columnId
    );
    const moveToColumnName = moveToColumn
        ? columnDisplayName(moveToColumn, t)
        : "";
    const moveToSprintName =
        moveTarget?.sprintId == undefined
            ? t("sprints.backlog")
            : (movePlanningSprints.find(
                  (sprint) => sprint.id === moveTarget.sprintId
              )?.name ?? t("sprints.backlog"));

    useEffect(() => {
        if (!task) return;
        setTitle(task.title);
        setDescription(savedDescription);
        setTitleDirty(false);
        setDescriptionDirty(false);
        descriptionEditedReference.current = false;
    }, [task?.id]);

    useEffect(() => {
        if (!task || titleDirty) return;
        setTitle(task.title);
    }, [task?.title, task?.id, titleDirty]);

    useEffect(() => {
        if (!task || descriptionDirty) return;
        setDescription(savedDescription);
    }, [savedDescription, task?.id, descriptionDirty]);

    useEffect(() => {
        setActivityOpen(false);
        setCopiedTaskText(false);
        setCopiedTaskLink(false);
        setBottomSnapPoint(TASK_DRAWER_SNAP_POINTS[0]);
        drawerBodyReference.current?.scrollTo({ top: 0 });
    }, [task?.id]);

    useEffect(() => {
        if (!shouldAnimateTaskSwap || taskSwapEpoch === 0) return;

        const timeoutId = globalThis.setTimeout(() => {
            clearTaskSwap();
        }, 350);

        return () => {
            globalThis.clearTimeout(timeoutId);
        };
    }, [clearTaskSwap, shouldAnimateTaskSwap, taskSwapEpoch]);

    useEffect(() => {
        if (!selectedTaskId || boardTask || isBoardTasksLoading) return;
        if (archivedTask) return;

        const targetBoardId =
            cachedOtherBoardId && cachedOtherBoardId !== boardId
                ? cachedOtherBoardId
                : projectTasks.find((item) => item.id === selectedTaskId)
                      ?.boardId;
        if (!targetBoardId || targetBoardId === boardId) return;

        void navigate({
            params: {
                boardId: targetBoardId,
                projectId,
            },
            search: selectedTaskId ? { task: selectedTaskId } : undefined,
            to: "/projects/$projectId/boards/$boardId",
        });
    }, [
        archivedTask,
        boardId,
        boardTask,
        cachedOtherBoardId,
        isBoardTasksLoading,
        navigate,
        projectId,
        projectTasks,
        selectedTaskId,
    ]);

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

    const handleCopyTaskLink = async () => {
        if (!task) return;

        const url = buildTaskShareUrl({
            projectSlug: project?.slug ?? projectId,
            taskKey: task.key,
        });

        try {
            await navigator.clipboard.writeText(url);
            setCopiedTaskLink(true);
            toast.success(t("fields.copiedTaskLink"));
            globalThis.setTimeout(() => setCopiedTaskLink(false), 1500);
        } catch {
            toast.error(t("copyFailed"));
        }
    };

    const handleCopyTaskText = async () => {
        // Description and Task Links are not in the copy until they load.
        if (!task || !detailsLoaded) return;

        const labelNames = (task.labelIds ?? [])
            .map(
                (labelId) =>
                    projectLabels.find((label) => label.id === labelId)?.name
            )
            .filter(Boolean);
        const sprintName = task.sprintId
            ? boardSprints.find((sprint) => sprint.id === task.sprintId)?.name
            : undefined;

        const metadataSections: TaskCopySection[] = [];
        if (copyMetadataFields.status) {
            metadataSections.push({
                name: t("fields.status"),
                value: isArchived
                    ? t("archive.badge")
                    : selectedColumn
                      ? columnDisplayName(selectedColumn, t)
                      : "",
            });
        }
        if (copyMetadataFields.board) {
            metadataSections.push({
                name: t("fields.board"),
                value: currentBoard?.name ?? "",
            });
        }
        if (copyMetadataFields.priority) {
            metadataSections.push({
                name: t("fields.priority"),
                value: task.priority
                    ? t(`priority.${task.priority}`)
                    : t("priority.none"),
            });
        }
        if (copyMetadataFields.estimate) {
            metadataSections.push({
                name: t("fields.estimate"),
                value:
                    task.estimate === undefined
                        ? t("estimate.none")
                        : t("estimate.points", { count: task.estimate }),
            });
        }
        if (copyMetadataFields.deadline) {
            metadataSections.push({
                name: t("fields.deadline"),
                value: task.deadline
                    ? formatDeadlineLong(task.deadline, appLocale())
                    : "",
            });
        }
        if (copyMetadataFields.author) {
            metadataSections.push({
                name: t("fields.author"),
                value: task.author?.name ?? t("fields.memberNone"),
            });
        }
        if (copyMetadataFields.assignee) {
            metadataSections.push({
                name: t("fields.assignee"),
                value: task.assignee?.name ?? t("fields.memberNone"),
            });
        }
        if (copyMetadataFields.labels) {
            metadataSections.push({
                name: t("fields.labels"),
                value: labelNames.join(", "),
            });
        }
        if (copyMetadataFields.sprint) {
            metadataSections.push({
                name: t("fields.sprint"),
                value: sprintName ?? t("sprints.backlog"),
            });
        }
        if (copyMetadataFields.subtasks) {
            const childTasks = subtasksOf(
                task.id,
                mentionProjectTasks.length > 0 ? mentionProjectTasks : tasks
            ).filter((child) => child.archivedAt == undefined);
            metadataSections.push({
                name: t("fields.subtasks"),
                value: formatTaskCopySubtaskLines(childTasks),
            });
        }
        if (copyMetadataFields.relatedTasks) {
            metadataSections.push({
                name: t("fields.relatedTasks"),
                value: formatTaskCopyRelatedTaskLines(relatedTasks, {
                    blockedBy: t("taskLinks.blockedBy"),
                    blocks: t("taskLinks.blocks"),
                    relatesTo: t("taskLinks.relatesTo"),
                }),
            });
        }

        const sections = buildTaskCopySections({
            customFields,
            description,
            descriptionFallbackLabel: t("fields.description"),
            includeTaskKey: copyIncludeTaskKey,
            includeTaskType: copyIncludeTaskType,
            metadataSections,
            taskKey: task.key,
            taskType: task.type,
            taskTypeLabel: t(`taskType.${task.type}`),
            taskTypeSectionName: t("fields.type"),
            title,
            titleLabel: t("fields.title"),
            valueByFieldId,
        });
        const plain = formatTaskCopyText(sections);
        const html = formatTaskCopyHtml(sections);
        if (!plain && !html) return;

        const copied = await copyRichTextToClipboard(html, plain);
        if (!copied) {
            toast.error(t("copyFailed"));
            return;
        }

        setCopiedTaskText(true);
        toast.success(t("fields.copiedTaskContent"));
        globalThis.setTimeout(() => setCopiedTaskText(false), 1500);
    };

    // Filled Custom fields the new type hides: ask first, so the values do
    // not look lost (they stay on the Task and come back with the old type).
    const requestTypeChange = (to: TaskType) => {
        if (!task) return;
        const hidden = typeChangeCheck.hiddenFields({
            description,
            from: task.type,
            to,
        });
        if (hidden.length === 0) {
            updateTaskDetails(task.id, { type: to });
            return;
        }
        setTypeChange({
            open: true,
            request: {
                fieldNames: hidden.map((field) =>
                    customFieldDisplayName(field, t("fields.description"))
                ),
                from: task.type,
                taskId: task.id,
                to,
            },
        });
    };

    const commitTitle = () => {
        if (!task || !canEdit) return;
        const next = title.trim();
        if (!next || next === task.title) {
            setTitle(task.title);
            setTitleDirty(false);
            return;
        }
        setTitleDirty(false);
        updateTaskDetails(task.id, { title: next });
    };

    const commitDescription = async (nextDescription?: string) => {
        // Before the saved Description loads there is nothing to compare to.
        if (!task || !canEdit || !detailsLoaded) return;
        const next =
            nextDescription ??
            (await descriptionEditorReference.current?.waitForIdle()) ??
            description;
        const current = savedDescription;
        const commit = resolveDescriptionCommit({
            current,
            edited: descriptionEditedReference.current,
            maxLength: TASK_DESCRIPTION_MAX_LENGTH,
            next,
        });
        descriptionEditedReference.current = false;
        setDescriptionDirty(false);
        if (commit.kind === "unchanged") return;
        if (commit.kind === "too_long") {
            toast.error(t("fields.descriptionTooLong"));
            setDescription(current);
            return;
        }
        updateTaskDetails(task.id, { description: commit.description });
    };

    /**
     * A #Task mention clicked in the Description: save the text being edited
     * first, since opening the other Task resets the draft (#444 CL-5).
     */
    const openMentionedTask = async (taskId: string) => {
        await commitDescription();
        selectTask(taskId);
    };

    const handleArchive = async () => {
        if (!task || isArchiving || isArchived) return;
        const { id, key } = task;
        setIsArchiving(true);
        // Clear first so archived-query fallback cannot reopen the drawer.
        clearSelectedTask();
        try {
            await archiveTask(id);
            toast.success(t("archive.archived", { key }));
        } catch (error) {
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("archive.archiveFailed")
            );
        } finally {
            setIsArchiving(false);
        }
    };

    const handleRestore = async () => {
        if (!task || isRestoring || !isArchived) return;
        setIsRestoring(true);
        try {
            await restoreTask(task.id);
            toast.success(t("archive.restored", { key: task.key }));
        } catch {
            toast.error(t("archive.restoreFailed"));
        } finally {
            setIsRestoring(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget || isDeleting) return;

        const { id, key } = deleteTarget;
        setIsDeleting(true);
        try {
            await deleteTask(id);
            setDeleteTarget(null);
            clearSelectedTask();
            toast.success(t("tasks.deleted", { key }));
        } catch (error) {
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("tasks.deleteFailed")
            );
        } finally {
            setIsDeleting(false);
        }
    };

    const openMoveToBoard = async (targetBoardId: string) => {
        if (
            !task ||
            isArchived ||
            targetBoardId === task.boardId ||
            isLoadingMoveColumns
        )
            return;

        setIsLoadingMoveColumns(true);
        try {
            const targetColumns = await loadMoveTargetColumns(
                queryClient,
                resolveBoardsProvider(isGuestSessionActive),
                projectId,
                targetBoardId
            );
            if (targetColumns.length === 0) {
                toast.error(t("boards.taskMoveFailed"));
                return;
            }

            const remappedStatus = remapTaskStatusForBoard(
                task.status,
                columns,
                targetColumns
            );

            setMoveTarget({
                boardId: targetBoardId,
                boardName:
                    boards.find((board) => board.id === targetBoardId)?.name ??
                    "",
                columnId: remappedStatus,
                columns: targetColumns.map((column) => ({
                    id: column.id as TaskStatus,
                    isDone: column.isDone,
                    name: column.name,
                })),
                sprintId: null,
            });
        } catch {
            toast.error(t("boards.taskMoveFailed"));
        } finally {
            setIsLoadingMoveColumns(false);
        }
    };

    const handleConfirmMove = async () => {
        if (!task || !moveTarget || isMoving) return;

        setIsMoving(true);
        try {
            await moveTaskToOtherBoard(
                task.id,
                moveTarget.boardId,
                moveTarget.columnId,
                canChooseMoveSprint ? moveTarget.sprintId : null
            );
            setMoveTarget(null);
            clearSelectedTask();
            toast.success(t("boards.taskMoved"));
            void navigate({
                params: {
                    boardId: moveTarget.boardId,
                    projectId,
                },
                to: "/projects/$projectId/boards/$boardId",
            });
        } catch (error) {
            const doneReason = taskDoneRefusalFromError(error);
            if (doneReason) {
                toastTaskDoneRefusal(t, doneReason);
                return;
            }
            if (subtaskLeftBehindFromError(error)) {
                // The move refetched the Boards on failure: the dialog now
                // counts the Subtasks that will move.
                toast.error(t("boards.taskMoveSubtasksChanged"));
                return;
            }
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("boards.taskMoveFailed")
            );
        } finally {
            setIsMoving(false);
        }
    };

    const drawerHeader = task ? (
        <DrawerHeader
            className={cn(
                "shrink-0 border-b border-primary/20 p-4 text-left",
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
                    {peek && (project?.name || currentBoard?.name) ? (
                        <span className="min-w-0 truncate">
                            {[project?.name, currentBoard?.name]
                                .filter(Boolean)
                                .join(" / ")}
                        </span>
                    ) : undefined}
                </p>
                {peek ? (
                    <Button
                        className={cn("shrink-0", DRAWER_ACTION_CLASS)}
                        data-testid="task-peek-open-on-board"
                        onClick={() => {
                            void handleOpenOnBoard();
                        }}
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
            <DrawerDescription className="text-code text-muted-foreground">
                {isArchived
                    ? t("archive.drawerDescription")
                    : t("drawerDescription")}
            </DrawerDescription>
        </DrawerHeader>
    ) : null;

    return (
        <>
            <Drawer
                onOpenChange={(open) => {
                    if (!open) {
                        const selectedIsOnThisBoard = Boolean(
                            selectedTaskId && (boardTask || archivedTask)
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
                                    className="@container/task-drawer scrollbar-board min-h-0 w-full min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-8"
                                    ref={drawerBodyReference}
                                >
                                    <div className="mx-auto grid w-full min-w-0 max-w-7xl grid-cols-1 gap-6 @3xl/task-drawer:grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)] @3xl/task-drawer:items-stretch @3xl/task-drawer:gap-8">
                                        {/* Title and Description */}
                                        <div className="flex min-w-0 flex-col gap-6">
                                            <div className="flex min-w-0 flex-col gap-2">
                                                <div className="flex min-w-0 items-center justify-between gap-3">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-title"
                                                    >
                                                        {t("fields.title")}
                                                    </Label>
                                                    <div className="flex shrink-0 items-center gap-2">
                                                        <Button
                                                            className={cn(
                                                                "shrink-0",
                                                                DRAWER_ACTION_CLASS
                                                            )}
                                                            onClick={() => {
                                                                void handleCopyTaskLink();
                                                            }}
                                                            size="sm"
                                                            type="button"
                                                            variant="outline"
                                                        >
                                                            {copiedTaskLink ? (
                                                                <Check
                                                                    className="text-emerald-500"
                                                                    data-icon="inline-start"
                                                                />
                                                            ) : (
                                                                <Share2 data-icon="inline-start" />
                                                            )}
                                                            <span className="hidden sm:inline">
                                                                {t(
                                                                    "fields.copyTaskLink"
                                                                )}
                                                            </span>
                                                            <span className="sm:hidden">
                                                                {t(
                                                                    "fields.share"
                                                                )}
                                                            </span>
                                                        </Button>
                                                        <Button
                                                            className={cn(
                                                                "shrink-0",
                                                                DRAWER_ACTION_CLASS
                                                            )}
                                                            disabled={
                                                                !detailsLoaded
                                                            }
                                                            onClick={() => {
                                                                void handleCopyTaskText();
                                                            }}
                                                            size="sm"
                                                            type="button"
                                                            variant="outline"
                                                        >
                                                            {copiedTaskText ? (
                                                                <Check
                                                                    className="text-emerald-500"
                                                                    data-icon="inline-start"
                                                                />
                                                            ) : (
                                                                <Copy data-icon="inline-start" />
                                                            )}
                                                            <span className="hidden sm:inline">
                                                                {t(
                                                                    "fields.copyTaskContent"
                                                                )}
                                                            </span>
                                                            <span className="sm:hidden">
                                                                {t(
                                                                    "fields.copy"
                                                                )}
                                                            </span>
                                                        </Button>
                                                    </div>
                                                </div>
                                                <Textarea
                                                    className="min-h-8 resize-none rounded-none border-primary/25 py-1 text-h3 font-semibold wrap-anywhere"
                                                    disabled={!canEdit}
                                                    id="task-title"
                                                    maxLength={
                                                        TASK_TITLE_MAX_LENGTH
                                                    }
                                                    onBlur={commitTitle}
                                                    onChange={(event) => {
                                                        setTitleDirty(true);
                                                        setTitle(
                                                            event.target.value.replaceAll(
                                                                "\n",
                                                                " "
                                                            )
                                                        );
                                                    }}
                                                    onKeyDown={(event) => {
                                                        if (
                                                            event.key ===
                                                                "Enter" &&
                                                            !event.shiftKey
                                                        ) {
                                                            event.preventDefault();
                                                            event.currentTarget.blur();
                                                        }
                                                    }}
                                                    rows={1}
                                                    value={title}
                                                />
                                            </div>

                                            <TaskCustomFieldsSection
                                                canEdit={canEdit}
                                                description={{
                                                    collapseEnabled:
                                                        collapseLongDescription,
                                                    dirty: descriptionDirty,
                                                    editorReference:
                                                        descriptionEditorReference,
                                                    loadState: detailsState,
                                                    maxLength:
                                                        TASK_DESCRIPTION_MAX_LENGTH,
                                                    mentionCandidates: canEdit
                                                        ? mentionCandidates
                                                        : undefined,
                                                    onBlur: () => {
                                                        void commitDescription();
                                                    },
                                                    onChange: (value) => {
                                                        descriptionEditedReference.current = true;
                                                        setDescriptionDirty(
                                                            true
                                                        );
                                                        setDescription(value);
                                                    },
                                                    onRetry: retryDetails,
                                                    onTaskMentionClick: (
                                                        taskId
                                                    ) => {
                                                        void openMentionedTask(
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
                                                        isSettled &&
                                                        canCreateTasks &&
                                                        !isArchived
                                                    }
                                                    canEdit={canEdit}
                                                    epic={task}
                                                    projectId={projectId}
                                                />
                                            ) : (
                                                <TaskSubtasksSection
                                                    boardId={boardId}
                                                    canAdd={canAddSubtask}
                                                    canRemoveParent={
                                                        canRemoveParent
                                                    }
                                                    canSetParent={canSetParent}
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
                                        {/* Type, Status, Priority, Deadline */}
                                        <div className="flex min-w-0 flex-col gap-5">
                                            <div className="grid min-w-0 grid-cols-2 gap-3">
                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-type"
                                                    >
                                                        {t("fields.type")}
                                                    </Label>
                                                    <TaskTypeField
                                                        canEdit={canChangeType}
                                                        canManageEpics={
                                                            isSettled &&
                                                            canCreateTasks
                                                        }
                                                        className={
                                                            FIELD_CONTROL_CLASS
                                                        }
                                                        epicTaskCount={
                                                            epicsById.get(
                                                                task.id
                                                            )?.taskCount ?? 0
                                                        }
                                                        id="task-type"
                                                        onChange={
                                                            requestTypeChange
                                                        }
                                                        task={task}
                                                        tasks={structureTasks}
                                                    />
                                                </div>

                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-status"
                                                    >
                                                        {t("fields.status")}
                                                    </Label>
                                                    {isArchived ? (
                                                        <Input
                                                            className={
                                                                FIELD_CONTROL_CLASS
                                                            }
                                                            disabled
                                                            id="task-status"
                                                            readOnly
                                                            value={t(
                                                                "archive.badge"
                                                            )}
                                                        />
                                                    ) : (
                                                        <Combobox
                                                            disabled={!canEdit}
                                                            isItemEqualToValue={(
                                                                a,
                                                                b
                                                            ) => a.id === b.id}
                                                            items={columns}
                                                            itemToStringLabel={(
                                                                item
                                                            ) =>
                                                                columnDisplayName(
                                                                    item,
                                                                    t
                                                                )
                                                            }
                                                            onValueChange={(
                                                                value
                                                            ) => {
                                                                if (
                                                                    value &&
                                                                    canEdit
                                                                ) {
                                                                    updateTaskStatus(
                                                                        task.id,
                                                                        value.id
                                                                    );
                                                                }
                                                            }}
                                                            value={
                                                                selectedColumn ??
                                                                null
                                                            }
                                                        >
                                                            <ComboboxInput
                                                                className={
                                                                    FIELD_CONTROL_CLASS
                                                                }
                                                                id="task-status"
                                                            />
                                                            <ComboboxContent>
                                                                <ComboboxEmpty>
                                                                    {t(
                                                                        "columns.noResults"
                                                                    )}
                                                                </ComboboxEmpty>
                                                                <ComboboxList>
                                                                    {(
                                                                        column: BoardColumn
                                                                    ) => (
                                                                        <ComboboxItem
                                                                            key={
                                                                                column.id
                                                                            }
                                                                            value={
                                                                                column
                                                                            }
                                                                        >
                                                                            {columnDisplayName(
                                                                                column,
                                                                                t
                                                                            )}
                                                                        </ComboboxItem>
                                                                    )}
                                                                </ComboboxList>
                                                            </ComboboxContent>
                                                        </Combobox>
                                                    )}
                                                </div>

                                                {boards.length > 1 ? (
                                                    <div className="flex min-w-0 flex-col gap-1.5">
                                                        <Label
                                                            className={
                                                                FIELD_LABEL_CLASS
                                                            }
                                                            htmlFor="task-board"
                                                        >
                                                            {t("fields.board")}
                                                        </Label>
                                                        <Select
                                                            disabled={
                                                                !canEdit ||
                                                                isLoadingMoveColumns ||
                                                                isMoving
                                                            }
                                                            key={task.id}
                                                            onValueChange={(
                                                                value
                                                            ) => {
                                                                if (
                                                                    typeof value !==
                                                                        "string" ||
                                                                    value ===
                                                                        task.boardId
                                                                ) {
                                                                    return;
                                                                }
                                                                void openMoveToBoard(
                                                                    value
                                                                );
                                                            }}
                                                            value={task.boardId}
                                                        >
                                                            <SelectTrigger
                                                                className={
                                                                    FIELD_CONTROL_CLASS
                                                                }
                                                                id="task-board"
                                                            >
                                                                <span className="min-w-0 flex-1 truncate text-left">
                                                                    {currentBoard?.name ??
                                                                        t(
                                                                            "boards.loading"
                                                                        )}
                                                                </span>
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                {boards.map(
                                                                    (board) => (
                                                                        <SelectItem
                                                                            key={
                                                                                board.id
                                                                            }
                                                                            value={
                                                                                board.id
                                                                            }
                                                                        >
                                                                            {
                                                                                board.name
                                                                            }
                                                                        </SelectItem>
                                                                    )
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                ) : undefined}

                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-priority"
                                                    >
                                                        {t("fields.priority")}
                                                    </Label>
                                                    <Select
                                                        disabled={!canEdit}
                                                        onValueChange={(
                                                            value
                                                        ) => {
                                                            if (
                                                                typeof value !==
                                                                "string"
                                                            ) {
                                                                return;
                                                            }
                                                            updateTaskDetails(
                                                                task.id,
                                                                {
                                                                    priority:
                                                                        value ===
                                                                        PRIORITY_NONE
                                                                            ? null
                                                                            : (value as TaskPriority),
                                                                }
                                                            );
                                                        }}
                                                        value={
                                                            task.priority ??
                                                            PRIORITY_NONE
                                                        }
                                                    >
                                                        <SelectTrigger
                                                            className={
                                                                FIELD_CONTROL_CLASS
                                                            }
                                                            id="task-priority"
                                                        >
                                                            <span>
                                                                {task.priority
                                                                    ? t(
                                                                          `priority.${task.priority}`
                                                                      )
                                                                    : t(
                                                                          "priority.none"
                                                                      )}
                                                            </span>
                                                        </SelectTrigger>
                                                        <SelectContent
                                                            alignItemWithTrigger={
                                                                false
                                                            }
                                                        >
                                                            <SelectItem
                                                                value={
                                                                    PRIORITY_NONE
                                                                }
                                                            >
                                                                {t(
                                                                    "priority.none"
                                                                )}
                                                            </SelectItem>
                                                            {TASK_PRIORITIES.map(
                                                                (priority) => (
                                                                    <SelectItem
                                                                        key={
                                                                            priority
                                                                        }
                                                                        value={
                                                                            priority
                                                                        }
                                                                    >
                                                                        {t(
                                                                            `priority.${priority}`
                                                                        )}
                                                                    </SelectItem>
                                                                )
                                                            )}
                                                        </SelectContent>
                                                    </Select>
                                                </div>

                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-estimate"
                                                    >
                                                        {t("fields.estimate")}
                                                    </Label>
                                                    {isEpic ? (
                                                        <Input
                                                            className={
                                                                FIELD_CONTROL_CLASS
                                                            }
                                                            disabled
                                                            id="task-estimate"
                                                            readOnly
                                                            title={t(
                                                                "epics.estimateRollupHint"
                                                            )}
                                                            value={t(
                                                                "epics.points",
                                                                {
                                                                    done:
                                                                        epicsById.get(
                                                                            task.id
                                                                        )
                                                                            ?.pointsDone ??
                                                                        0,
                                                                    total:
                                                                        epicsById.get(
                                                                            task.id
                                                                        )
                                                                            ?.pointsTotal ??
                                                                        0,
                                                                }
                                                            )}
                                                        />
                                                    ) : (
                                                        <Select
                                                            disabled={
                                                                !canSetEstimate
                                                            }
                                                            onValueChange={(
                                                                value
                                                            ) => {
                                                                if (
                                                                    typeof value !==
                                                                    "string"
                                                                ) {
                                                                    return;
                                                                }
                                                                updateTaskDetails(
                                                                    task.id,
                                                                    {
                                                                        estimate:
                                                                            value ===
                                                                            ESTIMATE_NONE
                                                                                ? null
                                                                                : (Number(
                                                                                      value
                                                                                  ) as (typeof TASK_ESTIMATE_VALUES)[number]),
                                                                    }
                                                                );
                                                            }}
                                                            value={
                                                                task.estimate ===
                                                                undefined
                                                                    ? ESTIMATE_NONE
                                                                    : String(
                                                                          task.estimate
                                                                      )
                                                            }
                                                        >
                                                            <SelectTrigger
                                                                className={
                                                                    FIELD_CONTROL_CLASS
                                                                }
                                                                id="task-estimate"
                                                            >
                                                                <span>
                                                                    {task.estimate ===
                                                                    undefined
                                                                        ? t(
                                                                              "estimate.none"
                                                                          )
                                                                        : t(
                                                                              "estimate.points",
                                                                              {
                                                                                  count: task.estimate,
                                                                              }
                                                                          )}
                                                                </span>
                                                            </SelectTrigger>
                                                            <SelectContent
                                                                alignItemWithTrigger={
                                                                    false
                                                                }
                                                            >
                                                                <SelectItem
                                                                    value={
                                                                        ESTIMATE_NONE
                                                                    }
                                                                >
                                                                    {t(
                                                                        "estimate.none"
                                                                    )}
                                                                </SelectItem>
                                                                {TASK_ESTIMATE_VALUES.map(
                                                                    (
                                                                        points
                                                                    ) => (
                                                                        <SelectItem
                                                                            key={
                                                                                points
                                                                            }
                                                                            value={String(
                                                                                points
                                                                            )}
                                                                        >
                                                                            {t(
                                                                                "estimate.points",
                                                                                {
                                                                                    count: points,
                                                                                }
                                                                            )}
                                                                        </SelectItem>
                                                                    )
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    )}
                                                </div>

                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-deadline"
                                                    >
                                                        {t("fields.deadline")}
                                                    </Label>
                                                    <TaskDeadlineField
                                                        disabled={!canEdit}
                                                        id="task-deadline"
                                                        onChange={(
                                                            deadline
                                                        ) => {
                                                            updateTaskDetails(
                                                                task.id,
                                                                {
                                                                    deadline,
                                                                }
                                                            );
                                                        }}
                                                        value={task.deadline}
                                                    />
                                                </div>
                                            </div>

                                            <div className="flex min-w-0 flex-col gap-1.5">
                                                <Label
                                                    className={
                                                        FIELD_LABEL_CLASS
                                                    }
                                                    htmlFor="task-epic"
                                                    id="task-epic-label"
                                                >
                                                    {isEpic
                                                        ? t("epics.color")
                                                        : t("epics.field")}
                                                </Label>
                                                {isEpic ? (
                                                    <EpicColorField
                                                        canEdit={canEdit}
                                                        labelledBy="task-epic-label"
                                                        onChange={(
                                                            epicColor
                                                        ) => {
                                                            updateTaskDetails(
                                                                task.id,
                                                                { epicColor }
                                                            );
                                                        }}
                                                        value={task.epicColor}
                                                    />
                                                ) : (
                                                    <TaskEpicField
                                                        canEdit={canEdit}
                                                        className={
                                                            FIELD_CONTROL_CLASS
                                                        }
                                                        epics={epics}
                                                        epicsById={epicsById}
                                                        id="task-epic"
                                                        onChange={(epicId) => {
                                                            updateTaskDetails(
                                                                task.id,
                                                                { epicId }
                                                            );
                                                        }}
                                                        task={task}
                                                    />
                                                )}
                                            </div>

                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-author"
                                                    >
                                                        {t("fields.author")}
                                                    </Label>
                                                    <TaskMemberField
                                                        disabled={!canEdit}
                                                        id="task-author"
                                                        onChange={(author) => {
                                                            updateTaskDetails(
                                                                task.id,
                                                                {
                                                                    author,
                                                                }
                                                            );
                                                        }}
                                                        projectId={projectId}
                                                        value={task.author}
                                                    />
                                                </div>

                                                <div className="flex flex-col gap-1.5">
                                                    <Label
                                                        className={
                                                            FIELD_LABEL_CLASS
                                                        }
                                                        htmlFor="task-assignee"
                                                    >
                                                        {t("fields.assignee")}
                                                    </Label>
                                                    <TaskMemberField
                                                        disabled={!canEdit}
                                                        id="task-assignee"
                                                        onChange={(
                                                            assignee
                                                        ) => {
                                                            updateTaskDetails(
                                                                task.id,
                                                                {
                                                                    assignee,
                                                                }
                                                            );
                                                        }}
                                                        projectId={projectId}
                                                        value={task.assignee}
                                                    />
                                                </div>
                                            </div>

                                            <TaskWatchersList
                                                projectId={projectId}
                                                taskId={task.id}
                                            />

                                            <div className="flex flex-col gap-1.5">
                                                <Label
                                                    className={
                                                        FIELD_LABEL_CLASS
                                                    }
                                                >
                                                    {t("fields.labels")}
                                                </Label>
                                                <TaskLabelsField
                                                    allowCreate={
                                                        allowCreateLabels
                                                    }
                                                    disabled={!canEdit}
                                                    labels={projectLabels}
                                                    onLabelIdsChange={(
                                                        labelIds
                                                    ) => {
                                                        updateTaskDetails(
                                                            task.id,
                                                            {
                                                                labelIds,
                                                            }
                                                        );
                                                    }}
                                                    projectId={projectId}
                                                    selectedIds={
                                                        task.labelIds ?? []
                                                    }
                                                />
                                            </div>

                                            {isEpic ? undefined : isArchived ? (
                                                (task.gitLinks?.length ?? 0) >
                                                1 ? (
                                                    <div className="flex flex-col gap-1">
                                                        {task.gitLinks?.map(
                                                            (link) => (
                                                                <GithubTaskMeta
                                                                    branchName={
                                                                        link.branchName
                                                                    }
                                                                    key={
                                                                        link.id
                                                                    }
                                                                    pr={link.pr}
                                                                />
                                                            )
                                                        )}
                                                    </div>
                                                ) : task.branchName ||
                                                  task.pr ? (
                                                    <GithubTaskMeta
                                                        branchName={
                                                            task.branchName
                                                        }
                                                        pr={task.pr}
                                                    />
                                                ) : undefined
                                            ) : (
                                                <TaskGithubPanel
                                                    allowedHeadPatterns={
                                                        currentBoard?.allowedHeadPatterns ??
                                                        []
                                                    }
                                                    baseBranchFor={
                                                        baseBranchFor
                                                    }
                                                    boardId={task.boardId}
                                                    canEdit={canEdit}
                                                    githubToken={githubToken}
                                                    onGitLinkChange={(
                                                        gitLink,
                                                        change
                                                    ) => {
                                                        updateTaskDetails(
                                                            task.id,
                                                            {
                                                                ...change,
                                                                gitLink,
                                                            }
                                                        );
                                                    }}
                                                    onLinkedCommitChange={(
                                                        linkedCommitSha
                                                    ) => {
                                                        updateTaskDetails(
                                                            task.id,
                                                            {
                                                                linkedCommitSha,
                                                            }
                                                        );
                                                    }}
                                                    projectId={projectId}
                                                    repositories={
                                                        gitRepositories
                                                    }
                                                    task={task}
                                                />
                                            )}

                                            {/* Live / fixture Git data per Repository — token or guest session */}
                                            {isEpic
                                                ? undefined
                                                : gitTabRepositories(
                                                      gitRepositories,
                                                      task.gitLinks
                                                  ).map(
                                                      ({
                                                          links,
                                                          repository,
                                                      }) => {
                                                          // Several Git links in one Repository: the Git tab follows the newest.
                                                          const link =
                                                              links.at(-1);
                                                          return canFetchTaskGitTab(
                                                              {
                                                                  isGuest:
                                                                      isGuestSessionActive,
                                                                  repoFullName:
                                                                      repository.fullName,
                                                                  taskKey:
                                                                      task.key,
                                                                  token: githubToken,
                                                              }
                                                          ) ? (
                                                              <TaskGitTab
                                                                  branchName={
                                                                      link?.branchName
                                                                  }
                                                                  isShared={
                                                                      link?.branchName
                                                                          ? isSharedBranch(
                                                                                link.branchName
                                                                            )
                                                                          : false
                                                                  }
                                                                  key={
                                                                      repository.id
                                                                  }
                                                                  linkedPrNumber={
                                                                      link?.pr
                                                                          ?.number
                                                                  }
                                                                  repoFullName={
                                                                      repository.fullName
                                                                  }
                                                                  repositoryLabel={
                                                                      gitRepositories.length >
                                                                      1
                                                                          ? repository.fullName
                                                                          : undefined
                                                                  }
                                                                  token={
                                                                      githubToken
                                                                  }
                                                              />
                                                          ) : undefined;
                                                      }
                                                  )}

                                            <div className="mt-auto flex flex-col gap-2 border-t border-primary/20 pt-4">
                                                {canDelete && !isArchived ? (
                                                    <Button
                                                        className={cn(
                                                            "w-full",
                                                            DRAWER_ACTION_CLASS
                                                        )}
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
                                                            className={cn(
                                                                "w-full",
                                                                DRAWER_ACTION_CLASS
                                                            )}
                                                            disabled={
                                                                isRestoring
                                                            }
                                                            onClick={() => {
                                                                void handleRestore();
                                                            }}
                                                            type="button"
                                                            variant="outline"
                                                        >
                                                            <RotateCcw data-icon="inline-start" />
                                                            {t(
                                                                "archive.restore"
                                                            )}
                                                        </Button>
                                                        <Button
                                                            className="w-full rounded-none"
                                                            disabled={
                                                                isDeleting
                                                            }
                                                            onClick={() =>
                                                                setDeleteTarget(
                                                                    {
                                                                        id: task.id,
                                                                        key: task.key,
                                                                        title: task.title,
                                                                    }
                                                                )
                                                            }
                                                            type="button"
                                                            variant="destructive"
                                                        >
                                                            <Trash2 data-icon="inline-start" />
                                                            {t("tasks.delete")}
                                                        </Button>
                                                    </>
                                                ) : undefined}
                                            </div>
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
                onCancel={() => {
                    setTypeChange((current) => ({ ...current, open: false }));
                }}
                onConfirm={(request) => {
                    setTypeChange((current) => ({ ...current, open: false }));
                    updateTaskDetails(request.taskId, { type: request.to });
                }}
                open={typeChange.open}
                request={typeChange.request}
            />

            <AlertDialog
                onOpenChange={(open) => {
                    if (!open && !isDeleting) setDeleteTarget(null);
                }}
                open={deleteTarget !== null}
            >
                <AlertDialogContent size="sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {t("tasks.deleteTitle", {
                                key: deleteTarget?.key ?? "",
                            })}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("tasks.deleteDescription", {
                                title: deleteTarget?.title ?? "",
                            })}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isDeleting}>
                            {t("tasks.deleteCancel")}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isDeleting}
                            onClick={() => {
                                void handleConfirmDelete();
                            }}
                            variant="destructive"
                        >
                            {t("tasks.deleteConfirm")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                onOpenChange={(open) => {
                    if (!open && !isMoving) setMoveTarget(null);
                }}
                open={moveTarget !== null}
            >
                <AlertDialogContent
                    className="min-w-0 overflow-hidden sm:max-w-sm"
                    size="sm"
                >
                    <AlertDialogHeader className="min-w-0">
                        <AlertDialogTitle className="max-w-full wrap-anywhere">
                            {t("boards.moveTitle", {
                                board: moveTarget?.boardName ?? "",
                            })}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("boards.moveDescription")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    {movingSubtaskCount > 0 ? (
                        <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
                            {t("boards.moveWithSubtasks", {
                                count: movingSubtaskCount,
                            })}
                        </p>
                    ) : undefined}

                    {task?.sprintId &&
                    (!canChooseMoveSprint ||
                        moveTarget?.sprintId == undefined) ? (
                        <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
                            {t("boards.moveClearsSprint")}
                        </p>
                    ) : undefined}

                    {moveTarget ? (
                        <div className="flex min-w-0 flex-col gap-2">
                            <Label htmlFor="move-task-column">
                                {t("boards.moveToColumn")}
                            </Label>
                            <Select
                                onValueChange={(value) => {
                                    if (typeof value !== "string") return;
                                    setMoveTarget((current) =>
                                        current
                                            ? {
                                                  ...current,
                                                  columnId: value as TaskStatus,
                                              }
                                            : current
                                    );
                                }}
                                value={moveTarget.columnId}
                            >
                                <SelectTrigger
                                    className="w-full min-w-0 overflow-hidden"
                                    id="move-task-column"
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        {moveToColumnName}
                                    </span>
                                </SelectTrigger>
                                <SelectContent alignItemWithTrigger={false}>
                                    {moveTarget.columns.map((column) => (
                                        <SelectItem
                                            key={column.id}
                                            value={column.id}
                                        >
                                            {columnDisplayName(column, t)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    ) : undefined}

                    {moveTarget && canChooseMoveSprint ? (
                        <div className="flex min-w-0 flex-col gap-2">
                            <Label htmlFor="move-task-sprint">
                                {t("boards.moveToSprint")}
                            </Label>
                            <Select
                                onValueChange={(value) => {
                                    if (typeof value !== "string") return;
                                    setMoveTarget((current) =>
                                        current
                                            ? {
                                                  ...current,
                                                  sprintId:
                                                      value === "backlog"
                                                          ? null
                                                          : value,
                                              }
                                            : current
                                    );
                                }}
                                value={moveTarget.sprintId ?? "backlog"}
                            >
                                <SelectTrigger
                                    className="w-full min-w-0 overflow-hidden"
                                    id="move-task-sprint"
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        {moveToSprintName}
                                    </span>
                                </SelectTrigger>
                                <SelectContent alignItemWithTrigger={false}>
                                    <SelectItem value="backlog">
                                        {t("sprints.backlog")}
                                    </SelectItem>
                                    {movePlanningSprints.map((sprint) => (
                                        <SelectItem
                                            key={sprint.id}
                                            value={sprint.id}
                                        >
                                            {sprint.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    ) : undefined}

                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isMoving}>
                            {t("boards.cancel")}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isMoving || !moveTarget?.columnId}
                            onClick={() => {
                                void handleConfirmMove();
                            }}
                        >
                            {t("boards.moveConfirm")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

const DEADLINE_START_MONTH = new Date(2000, 0);
const DEADLINE_END_MONTH = new Date(new Date().getFullYear() + 10, 11);

type TaskDeadlineFieldProperties = {
    disabled?: boolean;
    id: string;
    onChange: (deadline: null | string) => void;
    value?: string;
};

function TaskDeadlineField({
    disabled = false,
    id,
    onChange,
    value,
}: TaskDeadlineFieldProperties) {
    const { t } = useTranslation("board");
    const [open, setOpen] = useState(false);
    const selected = value ? parseIsoDate(value) : undefined;
    const locale = appLocale() === "ru" ? ru : enUS;

    return (
        <div className="flex gap-1.5">
            <Popover
                onOpenChange={(next) => {
                    if (disabled) return;
                    setOpen(next);
                }}
                open={open}
            >
                <PopoverTrigger
                    render={
                        <Button
                            className={cn(
                                FIELD_CONTROL_CLASS,
                                "flex-1 justify-start border-input bg-background font-normal dark:bg-background aria-expanded:bg-background dark:aria-expanded:bg-background dark:hover:bg-background",
                                !selected && "text-muted-foreground"
                            )}
                            disabled={disabled}
                            id={id}
                            variant="outline"
                        />
                    }
                >
                    <CalendarIcon data-icon="inline-start" />
                    <span className="truncate">
                        {selected && value
                            ? formatDeadlineLong(value, appLocale())
                            : t("fields.deadlinePlaceholder")}
                    </span>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto p-0">
                    <Calendar
                        captionLayout="dropdown"
                        disabled={disabled}
                        endMonth={DEADLINE_END_MONTH}
                        locale={locale}
                        mode="single"
                        onSelect={(date) => {
                            if (!date) return;
                            onChange(toIsoDate(date));
                            setOpen(false);
                        }}
                        selected={selected}
                        startMonth={DEADLINE_START_MONTH}
                    />
                </PopoverContent>
            </Popover>
            {selected && !disabled ? (
                <Button
                    aria-label={t("fields.deadlineClear")}
                    className="rounded-none"
                    onClick={() => {
                        onChange(null);
                    }}
                    size="icon"
                    type="button"
                    variant="outline"
                >
                    <XIcon />
                </Button>
            ) : undefined}
        </div>
    );
}
