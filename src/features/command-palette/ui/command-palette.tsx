import { useNavigate, useParams } from "@tanstack/react-router";
import {
    ArchiveIcon,
    BanIcon,
    BookmarkIcon,
    BugIcon,
    CornerUpLeftIcon,
    FolderIcon,
    LoaderCircleIcon,
    MoonIcon,
    PlusIcon,
    RotateCwIcon,
    SquareCheckBigIcon,
    SunIcon,
    UsersIcon,
    ZapIcon,
} from "lucide-react";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useTasksUiStore } from "@/entities/task";
import { formatProfileDisplayName, useAuth } from "@/features/auth";
import { useBoardColumns } from "@/features/boards";
import { resolveCommandPaletteTasksView } from "@/features/command-palette/lib/resolve-command-palette-tasks-view";
import { isCommandPaletteShortcut } from "@/features/command-palette/model/command-palette-shortcut";
import {
    type CommandPaletteGroup,
    destinationSearchTerms,
    formatDestinationPath,
    matchDestinations,
    resolveCommandPaletteGroupOrder,
} from "@/features/command-palette/model/navigation";
import {
    type CommandPaletteRecentItem,
    readCommandPaletteRecent,
    recordCommandPaletteRecent,
    resolveCommandPaletteRecent,
    resolveCommandPaletteRecentOwner,
    sameDestinationParameters,
} from "@/features/command-palette/model/recent";
import { resetCommandPaletteLocalState } from "@/features/command-palette/model/reset-command-palette-local-state";
import { resolveCreateTaskColumnGate } from "@/features/command-palette/model/resolve-create-task-column-gate";
import {
    type CommandPaletteIntent,
    type CommandPaletteMember,
    type CommandPaletteTaskType,
    openMemberSettingsIntent,
    resolveCommandPaletteMemberHits,
    resolveCommandPaletteTaskHits,
    resolveCommandPaletteVisibility,
    resolveCreateTaskIntent,
    resolveJumpTaskIntents,
    resolveOpenArchiveIntent,
    selectTaskIntent,
    shouldRemindGuestCreateTask,
    switchProjectIntent,
} from "@/features/command-palette/model/rules";
import { useCommandPaletteStore } from "@/features/command-palette/model/use-command-palette-store";
import { isGuest } from "@/features/guest-mode";
import { useProject, useProjectAccess, useProjects } from "@/features/projects";
import {
    resolveActiveSprintFilterIds,
    resolveCreateTaskSprint,
    useBoardSprints,
    useSprintsUiStore,
} from "@/features/sprints";
import {
    maybeSelectCreatedTask,
    useBoardTasks,
    useProjectTasks,
    useTaskDrawerPreferencesStore,
} from "@/features/tasks";
import {
    useTeam,
    useTeamAccess,
    useTeamMembers,
    useTeamOwnerProfile,
} from "@/features/teams";
import {
    type Destination,
    type DestinationContext,
    resolveDestinationAddress,
    resolveVisibleDestinations,
} from "@/shared/lib/destinations";
import { toQueryLoad } from "@/shared/lib/query-load-view";
import { useTheme } from "@/shared/lib/theme";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import {
    Command,
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/shared/shadcn/ui/command";
import { Label } from "@/shared/shadcn/ui/label";

const CREATE_TASK_TYPES: CommandPaletteTaskType[] = [
    "task",
    "story",
    "bug",
    "epic",
];

export function CommandPalette() {
    const { i18n, t } = useTranslation(["command", "common"]);
    const navigate = useNavigate();
    const parameters = useParams({ strict: false });
    const guest = isGuest();
    const { user } = useAuth();
    const userId = user?.id ?? null;
    const projectId =
        typeof parameters.projectId === "string" ? parameters.projectId : null;
    const boardId =
        typeof parameters.boardId === "string" ? parameters.boardId : null;
    const teamIdFromRoute =
        typeof parameters.teamId === "string" ? parameters.teamId : null;
    const { theme, toggleTheme } = useTheme();
    const { data: projects = [] } = useProjects();
    const { data: project } = useProject(projectId ?? "");
    const teamId = teamIdFromRoute ?? project?.team_id ?? null;
    const { canCreateTasks, canManageBoard, isSettled } = useProjectAccess(
        projectId ?? ""
    );
    const teamAccess = useTeamAccess(teamId ?? "");
    const { data: team } = useTeam(teamId ?? "");
    const { data: teamMembers = [] } = useTeamMembers(teamId ?? "");
    const { data: ownerProfile } = useTeamOwnerProfile(team?.owner_id);
    const { columns, columnsError, columnsReady } = useBoardColumns(
        projectId ?? "",
        boardId ?? ""
    );
    const { createTask } = useBoardTasks(projectId ?? "", boardId ?? "");
    const { data: sprints = [] } = useBoardSprints(boardId ?? "");
    const boardSprintScope = useSprintsUiStore(
        (state) => state.boardSprintScope
    );
    const selectedActiveSprintIds = useSprintsUiStore(
        (state) => state.selectedActiveSprintIds
    );
    const activeSprintIds = sprints
        .filter((sprint) => sprint.state === "active")
        .map((sprint) => sprint.id);
    const filteredActiveSprintIds = resolveActiveSprintFilterIds({
        activeSprintIds,
        selectedIds: selectedActiveSprintIds,
    });
    const createTaskSprint = resolveCreateTaskSprint({
        boardSprintScope,
        selectedActiveSprintIds: filteredActiveSprintIds,
    });
    const createSprintId =
        createTaskSprint.mode === "sprint"
            ? createTaskSprint.sprintId
            : undefined;
    const [includeArchived, setIncludeArchived] = useState(false);
    const isOpen = useCommandPaletteStore((state) => state.isOpen);
    // The palette is always mounted: Tasks load only once it opens, in one
    // request with the archive — "Include archived" filters, never refetches.
    const tasksQuery = useProjectTasks(projectId ?? "", isOpen, {
        includeArchived: true,
    });
    const projectTasks = tasksQuery.data ?? [];
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const openAfterCreate = useTaskDrawerPreferencesStore(
        (state) => state.openAfterCreate
    );
    const requestOpenArchiveDialog = useTasksUiStore(
        (state) => state.requestOpenArchiveDialog
    );
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const close = useCommandPaletteStore((state) => state.close);
    const open = useCommandPaletteStore((state) => state.open);
    const toggle = useCommandPaletteStore((state) => state.toggle);
    const [query, setQuery] = useState("");
    const [recentItems, setRecentItems] = useState<CommandPaletteRecentItem[]>(
        []
    );
    const [isCreating, setIsCreating] = useState(false);
    const isDark = theme === "dark";
    const themeLabel = isDark ? t("common:themeLight") : t("common:themeDark");
    const normalizedQuery = query.trim().toLowerCase();

    const routeContext = {
        boardId,
        canCreateTasks: isSettled && canCreateTasks,
        canViewMembers: teamAccess.isSettled && teamAccess.canView,
        isGuest: guest,
        projectId,
        teamId,
    };
    const paletteProjects = projects.map((projectItem) => ({
        id: projectItem.id,
        name: projectItem.name,
    }));
    const visibility = resolveCommandPaletteVisibility(
        routeContext,
        paletteProjects
    );
    const createIntents = CREATE_TASK_TYPES.map((taskType) =>
        resolveCreateTaskIntent(routeContext, query, taskType)
    ).filter(
        (
            intent
        ): intent is Extract<CommandPaletteIntent, { type: "create-task" }> =>
            intent !== null
    );
    const destinationContext: DestinationContext = {
        boardId,
        canManageBoard: isSettled && canManageBoard,
        canViewTeam: teamAccess.isSettled && teamAccess.canView,
        isGuest: guest,
        projectId,
        teamId,
    };
    const searchTranslators = [
        i18n.getFixedT("en", "command"),
        i18n.getFixedT("ru", "command"),
    ];
    const visibleDestinations = resolveVisibleDestinations(destinationContext);
    const destinationHits = matchDestinations(
        visibleDestinations,
        query,
        (destination) => destinationSearchTerms(destination, searchTranslators)
    );
    const paletteTasks = projectTasks.map((task) => ({
        archivedAt: task.archivedAt,
        boardId: task.boardId,
        id: task.id,
        key: task.key,
        title: task.title,
    }));
    const jumpCatalog = projectTasks.map((task) => ({
        archivedAt: task.archivedAt,
        boardId: task.boardId,
        hasOpenBlocker: task.hasOpenBlocker,
        id: task.id,
        key: task.key,
        parentId: task.parentId,
        // Lists carry open blockers, not Task Links (#426): only incoming
        // blocks peers offer a jump.
        relatedTasks: task.blockerIds?.map((otherId) => ({
            direction: "incoming" as const,
            kind: "blocks" as const,
            otherId,
        })),
    }));
    const taskHits = resolveCommandPaletteTaskHits(
        routeContext,
        paletteTasks,
        query,
        { includeArchived }
    );
    const tasksView = resolveCommandPaletteTasksView({
        load: toQueryLoad(tasksQuery),
        searching: normalizedQuery.length > 0,
        showTasks: visibility.tasks,
    });
    const tasksAnnouncement =
        tasksView === "loading"
            ? t("command:tasksLoading")
            : tasksView === "error"
              ? t("command:tasksLoadFailed")
              : "";
    const jumpIntents = resolveJumpTaskIntents(selectedTaskId, jumpCatalog);
    const visibleJumpIntents = jumpIntents.filter((jump) =>
        matchesJumpQuery(jump.kind, jump.targetKey, normalizedQuery, t)
    );
    const paletteMembers = buildPaletteMembers(
        ownerProfile,
        teamMembers,
        t("command:unknownMember")
    );
    const memberHits = resolveCommandPaletteMemberHits(
        routeContext,
        paletteMembers,
        query
    );
    const showTheme =
        normalizedQuery.length === 0 ||
        themeLabel.toLowerCase().includes(normalizedQuery) ||
        ["theme", "dark", "light"].some((keyword) =>
            keyword.includes(normalizedQuery)
        );
    const projectHits =
        normalizedQuery.length === 0
            ? paletteProjects
            : paletteProjects.filter((project) =>
                  project.name.toLowerCase().includes(normalizedQuery)
              );
    const archiveLabel = t("command:openArchive");
    const archiveIntent = matchesArchiveQuery(archiveLabel, normalizedQuery)
        ? resolveOpenArchiveIntent(routeContext)
        : null;
    const showActions =
        showTheme ||
        archiveIntent !== null ||
        createIntents.length > 0 ||
        visibleJumpIntents.length > 0;
    // Recent re-checks every entry against the current context — no access,
    // archived/deleted Task or unavailable Project → hidden.
    const recentHits =
        normalizedQuery.length === 0
            ? resolveCommandPaletteRecent(recentItems, {
                  destination: (item) =>
                      visibleDestinations.find((destination) => {
                          if (destination.id !== item.id) return false;
                          const address = resolveDestinationAddress(
                              destination,
                              destinationContext
                          );
                          return (
                              address !== null &&
                              sameDestinationParameters(
                                  address.params,
                                  item.params
                              )
                          );
                      }) ?? null,
                  project: (item) =>
                      visibility.switchProject
                          ? (paletteProjects.find(
                                (projectItem) =>
                                    projectItem.id === item.projectId
                            ) ?? null)
                          : null,
                  task: (item) =>
                      visibility.tasks && item.projectId === projectId
                          ? (projectTasks.find(
                                (task) =>
                                    task.id === item.taskId && !task.archivedAt
                            ) ?? null)
                          : null,
              })
            : [];
    const groupOrder = resolveCommandPaletteGroupOrder(query);
    const createColumnGate = resolveCreateTaskColumnGate(
        columnsReady,
        columns[0]?.id,
        columnsError
    );

    useEffect(() => {
        function onKeyDown(event: KeyboardEvent) {
            if (isCommandPaletteShortcut(event)) {
                event.preventDefault();
                toggle();
            }
        }

        globalThis.addEventListener("keydown", onKeyDown);
        return () => {
            globalThis.removeEventListener("keydown", onKeyDown);
        };
    }, [toggle]);

    useEffect(() => {
        if (!isOpen) return;
        const owner = resolveCommandPaletteRecentOwner(guest, userId);
        setRecentItems(owner ? readCommandPaletteRecent(owner) : []);
    }, [guest, isOpen, userId]);

    useEffect(() => {
        if (isOpen) return;
        const reset = resetCommandPaletteLocalState();
        setQuery(reset.query);
    }, [isOpen]);

    function runCreateTask(
        intent: Extract<CommandPaletteIntent, { type: "create-task" }>
    ) {
        if (isCreating || !projectId) return;
        if (createColumnGate === "loading") {
            toast.message(t("command:columnsLoading"));
            return;
        }
        if (createColumnGate === "error") {
            toast.error(t("command:columnsLoadFailed"));
            return;
        }
        if (createColumnGate === "empty") {
            toast.error(t("command:createTaskFailed"));
            return;
        }

        // Epics never join a Sprint — skip the Active Sprint scope for them.
        const isEpic = intent.taskType === "epic";
        if (!isEpic && createTaskSprint.mode === "pick") {
            toast.error(t("board:sprints.createPickRequired"));
            return;
        }

        const firstColumn = columns[0];
        if (!firstColumn) {
            toast.error(t("command:createTaskFailed"));
            return;
        }

        setIsCreating(true);
        void createTask(firstColumn.id, intent.title, {
            sprintId: isEpic ? undefined : createSprintId,
            taskType: intent.taskType,
        })
            .then((task) => {
                if (shouldRemindGuestCreateTask(guest)) {
                    toast.message(t("command:guestCreateReminder"));
                }
                maybeSelectCreatedTask(task.id, {
                    openAfterCreate,
                    selectTask,
                });
                close();
            })
            .catch(() => {
                toast.error(t("command:createTaskFailed"));
            })
            .finally(() => {
                setIsCreating(false);
            });
    }

    function rememberRecent(item: CommandPaletteRecentItem) {
        const owner = resolveCommandPaletteRecentOwner(guest, userId);
        if (owner) recordCommandPaletteRecent(owner, item);
    }

    function runSelectTask(
        intent: Extract<CommandPaletteIntent, { type: "select-task" }>
    ) {
        if (!projectId) return;
        rememberRecent({ kind: "task", projectId, taskId: intent.taskId });
        selectTask(intent.taskId);
        void navigate({
            params: {
                boardId: intent.boardId,
                projectId,
            },
            search: { task: intent.taskKey },
            to: "/projects/$projectId/boards/$boardId",
        });
        close();
    }

    function runDestination(destination: Destination) {
        const address = resolveDestinationAddress(
            destination,
            destinationContext
        );
        if (!address) return;
        rememberRecent({
            id: destination.id,
            kind: "destination",
            params: address.params,
        });
        void navigate(address);
        close();
    }

    function runSwitchProject(targetProjectId: string) {
        const intent = switchProjectIntent(targetProjectId);
        rememberRecent({ kind: "project", projectId: intent.projectId });
        void navigate({
            params: {
                projectId: intent.projectId,
            },
            to: "/projects/$projectId",
        });
        close();
    }

    function runOpenArchive(
        intent: Extract<CommandPaletteIntent, { type: "open-archive" }>
    ) {
        requestOpenArchiveDialog();
        void navigate({
            params: {
                boardId: intent.boardId,
                projectId: intent.projectId,
            },
            to: "/projects/$projectId/boards/$boardId",
        });
        close();
    }

    function destinationScope(destination: Destination): null | string {
        if (destination.group === "project") return project?.name ?? null;
        if (destination.group === "team") return team?.name ?? null;
        return null;
    }

    function renderDestinationItem(destination: Destination, prefix: string) {
        const title = t(destination.titleKey);
        const path = formatDestinationPath({
            parent:
                "parentKey" in destination ? t(destination.parentKey) : null,
            scope: destinationScope(destination),
            title,
        });
        const Icon = destination.icon;
        return (
            <CommandItem
                key={`${prefix}destination-${destination.id}`}
                onSelect={() => {
                    runDestination(destination);
                }}
                value={`${prefix}destination-${destination.id}`}
            >
                <Icon />
                <span className="min-w-0 truncate">{title}</span>
                {path ? (
                    <span className="ml-auto min-w-0 shrink truncate text-xs text-muted-foreground">
                        {path}
                    </span>
                ) : null}
            </CommandItem>
        );
    }

    function renderTaskItem(
        task: {
            archivedAt?: null | string;
            boardId: string;
            id: string;
            key: string;
            title: string;
        },
        prefix: string
    ) {
        return (
            <CommandItem
                key={`${prefix}task-${task.id}`}
                onSelect={() => {
                    runSelectTask(selectTaskIntent(task));
                }}
                value={`${prefix}task-${task.id}`}
            >
                <SquareCheckBigIcon />
                <span className="font-mono text-xs text-muted-foreground">
                    {task.key}
                </span>
                <span className="min-w-0 truncate">{task.title}</span>
                {task.archivedAt ? (
                    <span className="shrink-0 text-xs text-muted-foreground">
                        {t("command:archivedBadge")}
                    </span>
                ) : null}
            </CommandItem>
        );
    }

    function renderProjectItem(
        projectItem: { id: string; name: string },
        prefix: string
    ) {
        return (
            <CommandItem
                key={`${prefix}project-${projectItem.id}`}
                onSelect={() => {
                    runSwitchProject(projectItem.id);
                }}
                value={`${prefix}project-${projectItem.id}`}
            >
                <FolderIcon />
                <span>{projectItem.name}</span>
            </CommandItem>
        );
    }

    const groups: Record<CommandPaletteGroup, ReactNode> = {
        actions: showActions ? (
            <CommandGroup heading={t("command:actions")}>
                {showTheme ? (
                    <CommandItem
                        onSelect={() => {
                            toggleTheme();
                            close();
                        }}
                        value={themeLabel}
                    >
                        {isDark ? <SunIcon /> : <MoonIcon />}
                        <span>{themeLabel}</span>
                    </CommandItem>
                ) : null}
                {archiveIntent ? (
                    <CommandItem
                        onSelect={() => {
                            runOpenArchive(archiveIntent);
                        }}
                        value="open-archive"
                    >
                        <ArchiveIcon />
                        <span>{archiveLabel}</span>
                    </CommandItem>
                ) : null}
                {visibleJumpIntents.map((jump) => (
                    <CommandItem
                        key={`${jump.kind}-${jump.intent.taskId}`}
                        onSelect={() => {
                            runSelectTask(jump.intent);
                        }}
                        value={`jump-${jump.kind}-${jump.intent.taskId}`}
                    >
                        {jump.kind === "parent" ? (
                            <CornerUpLeftIcon />
                        ) : (
                            <BanIcon />
                        )}
                        <span>
                            {jump.kind === "parent"
                                ? t("command:goToParent")
                                : t("command:goToBlockingTask", {
                                      key: jump.targetKey,
                                  })}
                        </span>
                    </CommandItem>
                ))}
                {createIntents.map((intent) => (
                    <CommandItem
                        disabled={isCreating || createColumnGate === "loading"}
                        key={intent.taskType}
                        onSelect={() => {
                            runCreateTask(intent);
                        }}
                        value={`create-${intent.taskType}-${intent.title}`}
                    >
                        {createTaskTypeIcon(intent.taskType)}
                        <span>
                            {t(createTaskLabelKey(intent.taskType), {
                                title: intent.title,
                            })}
                        </span>
                    </CommandItem>
                ))}
            </CommandGroup>
        ) : null,
        members:
            visibility.searchMembers && memberHits.length > 0 ? (
                <CommandGroup heading={t("command:members")}>
                    {memberHits.map((member) => (
                        <CommandItem
                            key={member.userId}
                            onSelect={() => {
                                if (!teamId) return;
                                const intent = openMemberSettingsIntent(
                                    teamId,
                                    member.userId
                                );
                                void navigate({
                                    params: { teamId: intent.teamId },
                                    to: "/teams/$teamId/settings",
                                });
                                close();
                            }}
                            value={`member-${member.userId}`}
                        >
                            <UsersIcon />
                            <span className="min-w-0 truncate">
                                {member.displayName}
                            </span>
                            {member.username ? (
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                                    @{member.username}
                                </span>
                            ) : null}
                        </CommandItem>
                    ))}
                </CommandGroup>
            ) : null,
        navigation:
            destinationHits.length > 0 ? (
                <CommandGroup heading={t("command:navigation")}>
                    {destinationHits.map((destination) =>
                        renderDestinationItem(destination, "")
                    )}
                </CommandGroup>
            ) : null,
        projects:
            visibility.switchProject && projectHits.length > 0 ? (
                <CommandGroup heading={t("command:projects")}>
                    {projectHits.map((projectItem) =>
                        renderProjectItem(projectItem, "")
                    )}
                </CommandGroup>
            ) : null,
        recent:
            recentHits.length > 0 ? (
                <CommandGroup heading={t("command:recent")}>
                    {recentHits.map((hit) => {
                        if (hit.kind === "destination") {
                            return renderDestinationItem(hit.item, "recent-");
                        }
                        if (hit.kind === "task") {
                            return renderTaskItem(hit.item, "recent-");
                        }
                        return renderProjectItem(hit.item, "recent-");
                    })}
                </CommandGroup>
            ) : null,
        tasks:
            tasksView === "loading" ? (
                <CommandGroup heading={t("command:tasks")}>
                    {/* Shown here, announced by the live region outside the list. */}
                    <div
                        aria-hidden
                        className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground"
                    >
                        <LoaderCircleIcon
                            aria-hidden
                            className="size-4 shrink-0 motion-safe:animate-spin"
                        />
                        <span>{t("command:tasksLoading")}</span>
                    </div>
                </CommandGroup>
            ) : tasksView === "error" ? (
                <CommandGroup heading={t("command:tasks")}>
                    <p
                        aria-hidden
                        className="px-2 py-1.5 text-sm text-destructive"
                    >
                        {t("command:tasksLoadFailed")}
                    </p>
                    <CommandItem
                        onSelect={() => {
                            void tasksQuery.refetch();
                        }}
                        value="retry-tasks"
                    >
                        <RotateCwIcon />
                        <span>{t("command:tasksRetry")}</span>
                    </CommandItem>
                </CommandGroup>
            ) : tasksView === "hits" && taskHits.length > 0 ? (
                <CommandGroup heading={t("command:tasks")}>
                    {taskHits.map((task) => renderTaskItem(task, ""))}
                </CommandGroup>
            ) : null,
    };

    return (
        <CommandDialog
            description={t("command:description")}
            onOpenChange={(nextOpen) => {
                if (nextOpen) {
                    open();
                } else {
                    close();
                }
            }}
            open={isOpen}
            title={t("command:title")}
        >
            <Command
                className="**:data-[selected=true]:bg-primary/12 **:data-selected:bg-transparent"
                shouldFilter={false}
            >
                <CommandInput
                    onValueChange={setQuery}
                    placeholder={t("command:placeholder")}
                    value={query}
                />
                {visibility.tasks ? (
                    <div className="flex items-center gap-2 border-b border-primary/15 px-3 py-2">
                        <Checkbox
                            checked={includeArchived}
                            id="command-include-archived"
                            onCheckedChange={(checked) => {
                                setIncludeArchived(checked === true);
                            }}
                        />
                        <Label
                            className="cursor-pointer font-mono text-xs font-normal tracking-wide text-muted-foreground"
                            htmlFor="command-include-archived"
                        >
                            {t("command:includeArchived")}
                        </Label>
                    </div>
                ) : null}
                {/*
                 * A listbox owns only options and groups, so the Tasks load
                 * is announced here, outside it; mounted always, so the
                 * change of text is what screen readers hear.
                 */}
                <p
                    aria-atomic
                    aria-live="polite"
                    className="sr-only"
                    role="status"
                >
                    {tasksAnnouncement}
                </p>
                <CommandList>
                    {/* Before Tasks arrive a search is not "no matches" yet. */}
                    {tasksView === "loading" ? null : (
                        <CommandEmpty>
                            <span
                                aria-hidden
                                className="font-mono text-meta text-primary/70"
                            >
                                // no_matches
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {t("command:empty")}
                            </span>
                        </CommandEmpty>
                    )}
                    {groupOrder.map((group) => (
                        <Fragment key={group}>{groups[group]}</Fragment>
                    ))}
                </CommandList>
            </Command>
        </CommandDialog>
    );
}

function buildPaletteMembers(
    ownerProfile:
        | null
        | undefined
        | {
              first_name: null | string;
              id: string;
              last_name: null | string;
              username: null | string;
          },
    teamMembers: readonly {
        profile: null | {
            first_name: null | string;
            last_name: null | string;
            username: null | string;
        };
        user_id: string;
    }[],
    unknownLabel: string
): CommandPaletteMember[] {
    const byId = new Map<string, CommandPaletteMember>();

    if (ownerProfile) {
        byId.set(ownerProfile.id, {
            displayName: formatProfileDisplayName(ownerProfile) || unknownLabel,
            userId: ownerProfile.id,
            username: ownerProfile.username,
        });
    }

    for (const member of teamMembers) {
        if (!member.profile) continue;
        byId.set(member.user_id, {
            displayName:
                formatProfileDisplayName(member.profile) || unknownLabel,
            userId: member.user_id,
            username: member.profile.username,
        });
    }

    return [...byId.values()];
}

function createTaskLabelKey(
    taskType: CommandPaletteTaskType
):
    | "command:createBugWithTitle"
    | "command:createEpicWithTitle"
    | "command:createStoryWithTitle"
    | "command:createTaskWithTitle" {
    if (taskType === "bug") return "command:createBugWithTitle";
    if (taskType === "story") return "command:createStoryWithTitle";
    if (taskType === "epic") return "command:createEpicWithTitle";
    return "command:createTaskWithTitle";
}

function createTaskTypeIcon(taskType: CommandPaletteTaskType) {
    if (taskType === "bug") return <BugIcon />;
    if (taskType === "story") return <BookmarkIcon />;
    if (taskType === "epic") return <ZapIcon />;
    return <PlusIcon />;
}

function matchesArchiveQuery(label: string, normalizedQuery: string) {
    if (normalizedQuery.length === 0) {
        return true;
    }
    return [label.toLowerCase(), "archive", "archived", "архив"].some(
        (keyword) =>
            keyword.includes(normalizedQuery) ||
            normalizedQuery.includes(keyword)
    );
}

function matchesJumpQuery(
    kind: "blocker" | "parent",
    targetKey: string,
    normalizedQuery: string,
    translate: (key: string, options?: Record<string, string>) => string
): boolean {
    if (normalizedQuery.length === 0) {
        return true;
    }

    const label =
        kind === "parent"
            ? translate("command:goToParent").toLowerCase()
            : translate("command:goToBlockingTask", {
                  key: targetKey,
              }).toLowerCase();
    if (
        label.includes(normalizedQuery) ||
        targetKey.toLowerCase().includes(normalizedQuery)
    ) {
        return true;
    }

    const keywords =
        kind === "parent"
            ? ["parent", "родитель", "subtask"]
            : ["block", "blocker", "blocking", "блокер", "блокир"];

    return keywords.some(
        (keyword) =>
            keyword.includes(normalizedQuery) ||
            normalizedQuery.includes(keyword)
    );
}
