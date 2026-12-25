import type { KeyboardEventHandler } from "react";

import {
    Ban,
    Calendar,
    Flag,
    GitBranch,
    GitMerge,
    GitPullRequest,
    GitPullRequestClosed,
    type LucideIcon,
    User,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Task, TaskPullRequest } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";
import type { TaskCardEpic } from "@/features/tasks/lib/board-epics";
import type { SubtaskProgress } from "@/features/tasks/lib/board-subtask-visibility";

import { TaskLabelChips } from "@/features/labels/ui";
import {
    formatBranchName,
    isSharedBranch,
} from "@/features/tasks/lib/format-branch";
import {
    formatDeadline,
    isDeadlineOverdue,
} from "@/features/tasks/lib/format-deadline";
import { taskCardAccessibleName } from "@/features/tasks/lib/task-card-accessible-name";
import {
    type TaskPrBadge,
    taskPrBadge,
} from "@/features/tasks/lib/task-git-links";
import {
    PRIORITY_CLASS,
    PRIORITY_RAIL_CLASS,
    TASK_TYPE_ICON_CLASS,
} from "@/features/tasks/model/constants";
import { EpicBadge } from "@/features/tasks/ui/epic-badge";
import { TASK_CARD_OPEN_ATTRIBUTE } from "@/features/tasks/ui/task-card-open-focus";
import { useTaskRepositoryNames } from "@/features/tasks/ui/task-repository-names";
import { TASK_TYPE_ICON } from "@/features/tasks/ui/task-type-icon";
import { appLocale } from "@/shared/lib/app-locale";
import { KEYBOARD_DRAG_HANDLE_ATTRIBUTE } from "@/shared/lib/keyboard-drag";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Badge } from "@/shared/shadcn/ui/badge";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/shared/shadcn/ui/card";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/shared/shadcn/ui/tooltip";

const PR_STATE_CLASS: Record<TaskPullRequest["state"], string> = {
    closed: "text-red-500",
    merged: "text-purple-500",
    open: "text-emerald-500",
};

const PR_STATE_ICON: Record<TaskPullRequest["state"], LucideIcon> = {
    closed: GitPullRequestClosed,
    merged: GitMerge,
    open: GitPullRequest,
};

type TaskCardProperties = {
    epic?: TaskCardEpic;
    /**
     * Makes the open button the card's keyboard drag handle: Space on it
     * picks the card up (`HandleKeyboardSensor`), and it is described by the
     * drag instructions, the element with this id (TASK-255).
     */
    keyboardDragDescribedBy?: string;
    /**
     * Gets the open button as the drag's activator: after a keyboard drop
     * into another column dnd-kit gives focus back to it, not to the card's
     * first focusable element, the selection checkbox (TASK-255).
     */
    keyboardDragHandleRef?: (node: HTMLElement | null) => void;
    labels: ProjectLabel[];
    /**
     * Makes the title the card's open button, named with the key, title,
     * Priority and Assignee. A click on it bubbles to the card, which opens
     * the Task; keys open through this handler. The checkbox and PR link
     * stay siblings of this button, never inside it. Leave it out where the
     * card is only a picture (the drag overlay).
     */
    onOpenKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
    /** Key up on the open button; set it with `onOpenKeyDown`. */
    onOpenKeyUp?: KeyboardEventHandler<HTMLButtonElement>;
    selection?: TaskCardSelection;
    sprintBadge?: string;
    subtaskProgress?: SubtaskProgress;
    task: Task;
};

type TaskCardSelection = {
    checked: boolean;
    /** Always show checkbox (selection session active); else hover/focus on card. */
    forceVisible: boolean;
    onCheckedChange: () => void;
    /** Shift-click on the checkbox: select up to this card, as on the card. */
    onRangeSelect: () => void;
    toggleLabel: string;
};

export function TaskCard({
    epic,
    keyboardDragDescribedBy,
    keyboardDragHandleRef,
    labels,
    onOpenKeyDown,
    onOpenKeyUp,
    selection,
    sprintBadge,
    subtaskProgress,
    task,
}: TaskCardProperties) {
    const { t } = useTranslation("board");
    const assigneeName = task.assignee?.name;
    const overdue =
        task.deadline !== undefined && isDeadlineOverdue(task.deadline);
    const shared = task.branchName ? isSharedBranch(task.branchName) : false;
    const TypeIcon = TASK_TYPE_ICON[task.type];
    const typeLabel = t(`taskType.${task.type}`);
    const prBadge = taskPrBadge(task);
    const PrIcon =
        prBadge?.kind === "single"
            ? PR_STATE_ICON[prBadge.pr.state]
            : undefined;
    const branchCount = (task.gitLinks ?? []).filter(
        (link) => link.branchName
    ).length;
    const showSelectionControl =
        selection !== undefined &&
        (selection.forceVisible || selection.checked);

    return (
        <Card
            className={cn(
                "relative cursor-grab rounded-none bg-background py-2.5 ring-1 ring-border transition-[background,box-shadow] duration-150 ease-[var(--ease-out-quart)] active:cursor-grabbing",
                "hover:bg-muted/80 hover:ring-primary/25",
                "group-hover/task:bg-muted/80 group-hover/task:ring-primary/25",
                task.priority &&
                    cn(
                        "before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:content-['']",
                        PRIORITY_RAIL_CLASS[task.priority]
                    )
            )}
            size="sm"
        >
            <CardHeader className="gap-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span className="relative inline-flex size-3.5 shrink-0 items-center justify-center">
                            <TypeIcon
                                aria-hidden={showSelectionControl || undefined}
                                aria-label={typeLabel}
                                className={cn(
                                    "size-3.5 shrink-0 transition-opacity",
                                    TASK_TYPE_ICON_CLASS[task.type],
                                    selection &&
                                        (showSelectionControl
                                            ? "pointer-events-none opacity-0"
                                            : "group-hover/task:opacity-0 group-focus-within/task:opacity-0 pointer-coarse:opacity-0")
                                )}
                            />
                            {selection ? (
                                <span
                                    className={cn(
                                        // Expand hit target beyond the 14px icon (~44px):
                                        // taps near the checkbox toggle it, never arm card
                                        // drag or open the card. Shown on touch screens,
                                        // which have no hover, in place of the type icon.
                                        "absolute -inset-3 z-10 flex min-h-11 min-w-11 cursor-pointer items-center justify-center transition-opacity",
                                        showSelectionControl
                                            ? "opacity-100"
                                            : "pointer-events-none opacity-0 group-hover/task:pointer-events-auto group-hover/task:opacity-100 group-focus-within/task:pointer-events-auto group-focus-within/task:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
                                    )}
                                    data-no-card-open
                                    data-no-dnd=""
                                    onClick={(event) => {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        // A click on the Checkbox toggles it itself.
                                        if (
                                            event.target === event.currentTarget
                                        ) {
                                            selection.onCheckedChange();
                                        }
                                    }}
                                    // Capture: runs before the Checkbox's own toggle.
                                    onClickCapture={(event) => {
                                        if (!event.shiftKey) return;
                                        event.preventDefault();
                                        event.stopPropagation();
                                        selection.onRangeSelect();
                                    }}
                                    // Two quick taps would reach the card as a
                                    // double-click and open it.
                                    onDoubleClick={(event) => {
                                        event.stopPropagation();
                                    }}
                                    onPointerDown={(event) => {
                                        event.stopPropagation();
                                    }}
                                >
                                    <Checkbox
                                        aria-label={selection.toggleLabel}
                                        checked={selection.checked}
                                        className="size-3.5 cursor-pointer after:hidden"
                                        data-no-dnd=""
                                        onCheckedChange={() => {
                                            selection.onCheckedChange();
                                        }}
                                    />
                                </span>
                            ) : undefined}
                        </span>
                        <span className="truncate text-meta text-muted-foreground">
                            {task.key}
                        </span>
                        {task.parentKey ? (
                            <Badge
                                className="max-w-28 shrink-0 truncate rounded-sm font-mono text-[0.625rem]"
                                title={t("subtasks.parentBadge", {
                                    key: task.parentKey,
                                })}
                                variant="outline"
                            >
                                {task.parentKey}
                            </Badge>
                        ) : undefined}
                        {task.hasOpenBlocker ? (
                            <span
                                className="inline-flex shrink-0 text-destructive"
                                title={t("taskLinks.blockerBadge")}
                            >
                                <Ban
                                    aria-label={t("taskLinks.blockerBadge")}
                                    className="size-3.5"
                                />
                            </span>
                        ) : undefined}
                        {subtaskProgress ? (
                            <Badge
                                className="shrink-0 rounded-sm font-mono text-[0.625rem]"
                                title={t("subtasks.progressBadge", {
                                    done: subtaskProgress.done,
                                    total: subtaskProgress.total,
                                })}
                                variant="secondary"
                            >
                                {t("subtasks.progressBadge", {
                                    done: subtaskProgress.done,
                                    total: subtaskProgress.total,
                                })}
                            </Badge>
                        ) : undefined}
                        {task.estimate === undefined ? undefined : (
                            <span
                                className="shrink-0 text-meta font-medium text-foreground/80"
                                title={t("estimate.points", {
                                    count: task.estimate,
                                })}
                            >
                                {task.estimate}
                            </span>
                        )}
                    </span>
                    {prBadge?.kind === "single" && PrIcon ? (
                        <TooltipProvider delay={200}>
                            <Tooltip>
                                <TooltipTrigger
                                    render={
                                        <a
                                            aria-label={t("prLink", {
                                                number: prBadge.pr.number,
                                                state: t(
                                                    `prState.${prBadge.pr.state}`
                                                ),
                                            })}
                                            className={cn(
                                                "inline-flex shrink-0 cursor-pointer items-center gap-1 text-code outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
                                                PR_STATE_CLASS[prBadge.pr.state]
                                            )}
                                            href={prBadge.pr.url}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                            }}
                                            onPointerDown={(event) => {
                                                event.stopPropagation();
                                            }}
                                            rel="noreferrer"
                                            target="_blank"
                                        />
                                    }
                                >
                                    <PrIcon
                                        aria-hidden
                                        className="size-3 shrink-0"
                                    />
                                    #{prBadge.pr.number}
                                </TooltipTrigger>
                                <TooltipContent side="top">
                                    {t("prTooltip", {
                                        number: prBadge.pr.number,
                                        state: t(`prState.${prBadge.pr.state}`),
                                    })}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    ) : prBadge?.kind === "aggregate" ? (
                        <AggregatePrBadge badge={prBadge} />
                    ) : undefined}
                </div>

                <CardTitle className="text-ui font-semibold leading-snug text-foreground">
                    {onOpenKeyDown ? (
                        // No onClick: the click bubbles to the card, which
                        // opens the Task or toggles selection and skips the
                        // click that ends a drag.
                        <button
                            aria-describedby={keyboardDragDescribedBy}
                            aria-label={taskCardAccessibleName(task, t)}
                            className="block w-full cursor-[inherit] text-left outline-none"
                            {...{ [TASK_CARD_OPEN_ATTRIBUTE]: "" }}
                            {...(keyboardDragDescribedBy
                                ? { [KEYBOARD_DRAG_HANDLE_ATTRIBUTE]: "" }
                                : undefined)}
                            onKeyDown={onOpenKeyDown}
                            onKeyUp={onOpenKeyUp}
                            ref={keyboardDragHandleRef}
                            type="button"
                        >
                            <span className="line-clamp-3">{task.title}</span>
                        </button>
                    ) : (
                        <span className="line-clamp-3">{task.title}</span>
                    )}
                </CardTitle>

                {task.branchName ? (
                    <TooltipProvider delay={200}>
                        <Tooltip>
                            <TooltipTrigger
                                className={cn(
                                    "inline-flex min-w-0 max-w-full cursor-default items-center gap-1.5 border border-border bg-background px-1.5 py-0.5 text-code",
                                    shared
                                        ? "text-muted-foreground/70"
                                        : "text-muted-foreground"
                                )}
                                render={<span />}
                            >
                                <GitBranch
                                    aria-hidden
                                    className="size-3 shrink-0"
                                />
                                <span className="truncate">
                                    {formatBranchName(task.branchName)}
                                </span>
                                {branchCount > 1 ? (
                                    <span className="shrink-0">
                                        +{branchCount - 1}
                                    </span>
                                ) : undefined}
                            </TooltipTrigger>
                            <TooltipContent side="top">
                                {branchCount > 1
                                    ? (task.gitLinks ?? [])
                                          .flatMap((link) =>
                                              link.branchName
                                                  ? [link.branchName]
                                                  : []
                                          )
                                          .join(", ")
                                    : shared
                                      ? `${task.branchName} · ${t("github.sharedBranchTitle")}`
                                      : task.branchName}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                ) : undefined}

                {epic ? (
                    <EpicBadge
                        className="self-start"
                        color={epic.color}
                        title={epic.title}
                        tooltip={t("epics.cardBadge", {
                            key: epic.key,
                            title: epic.title,
                        })}
                    />
                ) : undefined}

                {labels.length > 0 ? (
                    <TaskLabelChips labels={labels} />
                ) : undefined}

                {sprintBadge ? (
                    <Badge
                        className="max-w-full truncate rounded-sm font-mono text-[0.625rem]"
                        variant="outline"
                    >
                        {sprintBadge}
                    </Badge>
                ) : undefined}
            </CardHeader>

            <CardContent className="flex items-center justify-between gap-2 pt-0">
                <span className="flex min-w-0 items-center gap-2">
                    {task.deadline ? (
                        <span
                            className={cn(
                                "inline-flex min-w-0 items-center gap-1 text-code",
                                overdue
                                    ? "text-destructive"
                                    : "text-muted-foreground"
                            )}
                        >
                            <Calendar aria-hidden className="size-3 shrink-0" />
                            <span className="truncate">
                                {formatDeadline(task.deadline, appLocale())}
                            </span>
                        </span>
                    ) : undefined}
                    {task.priority ? (
                        <span
                            className={cn(
                                "inline-flex shrink-0 items-center gap-1 text-meta",
                                PRIORITY_CLASS[task.priority]
                            )}
                        >
                            <Flag aria-hidden className="size-3 shrink-0" />
                            {t(`priority.${task.priority}`)}
                        </span>
                    ) : undefined}
                </span>

                <Avatar size="sm">
                    {task.assignee?.avatarUrl ? (
                        <AvatarImage
                            alt={assigneeName ?? ""}
                            src={task.assignee.avatarUrl}
                        />
                    ) : undefined}
                    <AvatarFallback className="text-meta">
                        {assigneeName ? (
                            initials(assigneeName)
                        ) : (
                            <User className="size-3" />
                        )}
                    </AvatarFallback>
                </Avatar>
            </CardContent>
        </Card>
    );
}

/** One badge for several Git links: "2 PR · 1 merged", breakdown per Repository in the tooltip. */
function AggregatePrBadge({
    badge,
}: {
    badge: Extract<TaskPrBadge, { kind: "aggregate" }>;
}) {
    const { t } = useTranslation("board");
    const repositoryNames = useTaskRepositoryNames();
    const Icon = PR_STATE_ICON[badge.state];
    const label =
        badge.mergedCount > 0
            ? t("prAggregateMerged", {
                  count: badge.prCount,
                  merged: badge.mergedCount,
              })
            : t("prAggregate", { count: badge.prCount });

    return (
        <TooltipProvider delay={200}>
            <Tooltip>
                <TooltipTrigger
                    aria-label={label}
                    className={cn(
                        "inline-flex shrink-0 cursor-default items-center gap-1 text-code outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        PR_STATE_CLASS[badge.state]
                    )}
                    render={<span tabIndex={0} />}
                >
                    <Icon aria-hidden className="size-3 shrink-0" />
                    {label}
                </TooltipTrigger>
                <TooltipContent side="top">
                    <ul className="flex flex-col gap-0.5">
                        {badge.entries.map((entry) => {
                            const repository =
                                repositoryNames.get(entry.repositoryId) ??
                                t("github.unknownRepository");
                            return (
                                <li key={entry.repositoryId}>
                                    {entry.pr
                                        ? t("prBreakdownLine", {
                                              number: entry.pr.number,
                                              repository,
                                              state: t(
                                                  `prState.${entry.pr.state}`
                                              ),
                                          })
                                        : t("prBreakdownNoPr", {
                                              repository,
                                          })}
                                </li>
                            );
                        })}
                    </ul>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

function initials(name: string): string {
    const parts = name
        .trim()
        .split(/[\s_-]+/)
        .filter(Boolean);

    if (parts.length >= 2) {
        return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
    }

    return name.slice(0, 2).toUpperCase();
}
