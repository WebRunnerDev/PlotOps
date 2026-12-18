import type { ReactNode } from "react";

import { useParams } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CommandPaletteGroup } from "@/features/command-palette/model/navigation";
import type {
    CommandPaletteIntent,
    CommandPaletteTaskType,
} from "@/features/command-palette/model/rules";
import type {
    Destination,
    DestinationContext,
} from "@/shared/lib/destinations";

import { useTasksUiStore } from "@/entities/task";
import { useAuth } from "@/features/auth";
import { buildPaletteMembers } from "@/features/command-palette/lib/build-palette-members";
import {
    matchesArchiveQuery,
    matchesJumpQuery,
} from "@/features/command-palette/lib/match-action-query";
import { resolveCommandPaletteTasksView } from "@/features/command-palette/lib/resolve-command-palette-tasks-view";
import { isCommandPaletteShortcut } from "@/features/command-palette/model/command-palette-shortcut";
import {
    destinationSearchTerms,
    matchDestinations,
    resolveCommandPaletteGroupOrder,
} from "@/features/command-palette/model/navigation";
import {
    resolveCommandPaletteRecent,
    sameDestinationParameters,
} from "@/features/command-palette/model/recent";
import { resetCommandPaletteLocalState } from "@/features/command-palette/model/reset-command-palette-local-state";
import {
    resolveCommandPaletteMemberHits,
    resolveCommandPaletteTaskHits,
    resolveCommandPaletteVisibility,
    resolveCreateTaskIntent,
    resolveJumpTaskIntents,
    resolveOpenArchiveIntent,
    selectTaskIntent,
} from "@/features/command-palette/model/rules";
import { useCommandPaletteStore } from "@/features/command-palette/model/use-command-palette-store";
import { usePaletteCreateTask } from "@/features/command-palette/model/use-palette-create-task";
import { usePaletteNavigation } from "@/features/command-palette/model/use-palette-navigation";
import { usePaletteRecent } from "@/features/command-palette/model/use-palette-recent";
import { PaletteActionsGroup } from "@/features/command-palette/ui/palette-actions-group";
import {
    PaletteDestinationItem,
    PaletteProjectItem,
    PaletteTaskItem,
} from "@/features/command-palette/ui/palette-items";
import { PaletteMembersGroup } from "@/features/command-palette/ui/palette-members-group";
import { PaletteTasksGroup } from "@/features/command-palette/ui/palette-tasks-group";
import { isGuest } from "@/features/guest-mode";
import { useProject, useProjectAccess, useProjects } from "@/features/projects";
import { useBoardTasks, useProjectTasks } from "@/features/tasks";
import {
    useTeam,
    useTeamAccess,
    useTeamMembers,
    useTeamOwnerProfile,
} from "@/features/teams";
import { APP_LOCALES } from "@/shared/lib/app-locale";
import {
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
    CommandList,
} from "@/shared/shadcn/ui/command";
import { Label } from "@/shared/shadcn/ui/label";

const CREATE_TASK_TYPES: CommandPaletteTaskType[] = [
    "task",
    "story",
    "bug",
    "epic",
];

/**
 * Ctrl+K palette. Always mounted, its list only while open, so requests and
 * state that must survive a close are held here; the groups only render.
 */
export function CommandPalette() {
    const { i18n, t } = useTranslation(["command", "common"]);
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
    // Not read here, yet mounted: the palette is on every page, so this keeps
    // the Project's Tasks live where nothing else does (the List page), and
    // on a Board's page loads its Tasks while the Project is still loading.
    useBoardTasks(projectId ?? "", boardId ?? "");
    const [includeArchived, setIncludeArchived] = useState(false);
    const isOpen = useCommandPaletteStore((state) => state.isOpen);
    // The palette is always mounted: Tasks load only once it opens, in one
    // request with the archive — "Include archived" filters, never refetches.
    const tasksQuery = useProjectTasks(projectId ?? "", isOpen, {
        includeArchived: true,
    });
    const projectTasks = tasksQuery.data ?? [];
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const close = useCommandPaletteStore((state) => state.close);
    const open = useCommandPaletteStore((state) => state.open);
    const toggle = useCommandPaletteStore((state) => state.toggle);
    const [query, setQuery] = useState("");
    const { createDisabled, runCreateTask } = usePaletteCreateTask({
        boardId,
        projectId,
    });
    const { recentItems, rememberRecent } = usePaletteRecent({
        isOpen,
        userId,
    });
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
    const {
        runDestination,
        runOpenArchive,
        runOpenMember,
        runSelectTask,
        runSwitchProject,
    } = usePaletteNavigation({
        destinationContext,
        projectId,
        rememberRecent,
        teamId,
    });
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

    // Navigation matches its keywords in every UI language; the app loads
    // only the one it shows (TASK-211).
    useEffect(() => {
        if (isOpen) void i18n.loadLanguages([...APP_LOCALES]);
    }, [i18n, isOpen]);

    useEffect(() => {
        if (isOpen) return;
        const reset = resetCommandPaletteLocalState();
        setQuery(reset.query);
    }, [isOpen]);

    function destinationScope(destination: Destination): null | string {
        if (destination.group === "project") return project?.name ?? null;
        if (destination.group === "team") return team?.name ?? null;
        return null;
    }

    const groups: Record<CommandPaletteGroup, ReactNode> = {
        actions: showActions ? (
            <PaletteActionsGroup
                archiveIntent={archiveIntent}
                createDisabled={createDisabled}
                createIntents={createIntents}
                isDark={isDark}
                jumpIntents={visibleJumpIntents}
                onCreateTask={runCreateTask}
                onOpenArchive={runOpenArchive}
                onSelectTask={runSelectTask}
                onToggleTheme={() => {
                    toggleTheme();
                    close();
                }}
                showTheme={showTheme}
                themeLabel={themeLabel}
            />
        ) : null,
        members:
            visibility.searchMembers && memberHits.length > 0 ? (
                <PaletteMembersGroup
                    members={memberHits}
                    onSelect={runOpenMember}
                />
            ) : null,
        navigation:
            destinationHits.length > 0 ? (
                <CommandGroup heading={t("command:navigation")}>
                    {destinationHits.map((destination) => (
                        <PaletteDestinationItem
                            destination={destination}
                            key={destination.id}
                            onSelect={() => {
                                runDestination(destination);
                            }}
                            scope={destinationScope(destination)}
                        />
                    ))}
                </CommandGroup>
            ) : null,
        projects:
            visibility.switchProject && projectHits.length > 0 ? (
                <CommandGroup heading={t("command:projects")}>
                    {projectHits.map((projectItem) => (
                        <PaletteProjectItem
                            key={projectItem.id}
                            onSelect={() => {
                                runSwitchProject(projectItem.id);
                            }}
                            project={projectItem}
                        />
                    ))}
                </CommandGroup>
            ) : null,
        recent:
            recentHits.length > 0 ? (
                <CommandGroup heading={t("command:recent")}>
                    {recentHits.map((hit) => {
                        if (hit.kind === "destination") {
                            return (
                                <PaletteDestinationItem
                                    destination={hit.item}
                                    key={`destination-${hit.item.id}`}
                                    onSelect={() => {
                                        runDestination(hit.item);
                                    }}
                                    prefix="recent-"
                                    scope={destinationScope(hit.item)}
                                />
                            );
                        }
                        if (hit.kind === "task") {
                            return (
                                <PaletteTaskItem
                                    key={`task-${hit.item.id}`}
                                    onSelect={() => {
                                        runSelectTask(
                                            selectTaskIntent(hit.item)
                                        );
                                    }}
                                    prefix="recent-"
                                    task={hit.item}
                                />
                            );
                        }
                        return (
                            <PaletteProjectItem
                                key={`project-${hit.item.id}`}
                                onSelect={() => {
                                    runSwitchProject(hit.item.id);
                                }}
                                prefix="recent-"
                                project={hit.item}
                            />
                        );
                    })}
                </CommandGroup>
            ) : null,
        tasks:
            tasksView === "none" ? null : (
                <PaletteTasksGroup
                    onRetry={() => {
                        void tasksQuery.refetch();
                    }}
                    onSelectTask={runSelectTask}
                    tasks={taskHits}
                    view={tasksView}
                />
            ),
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
