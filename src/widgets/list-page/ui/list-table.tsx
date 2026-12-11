import type { ReactNode } from "react";

import { ArrowDown, ArrowUp, ArrowUpDown, Calendar } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ProjectLabel } from "@/features/labels";
import type { ListColumn, ListSort, ListTask } from "@/features/list";

import { columnDisplayName } from "@/entities/board-column";
import {
    formatDeadline,
    isDeadlineOverdue,
    PRIORITY_DOT_CLASS,
    toIsoDate,
} from "@/features/tasks";
import { EpicColorDot, TaskTypeIcon } from "@/features/tasks/ui";
import { appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";

type ListTableProperties = {
    columns: ListColumn[];
    labelsById: ReadonlyMap<string, ProjectLabel>;
    onOpenTask: (task: ListTask) => void;
    onSort: (column: ListColumn) => void;
    /** The Task open in the panel, highlighted in place. */
    openTaskId?: string;
    sort: ListSort;
    tasks: ListTask[];
};

/** Minimum widths keep cells readable; the region scrolls sideways. */
const COLUMN_CLASS: Partial<Record<ListColumn, string>> = {
    assignee: "min-w-36",
    board: "min-w-28",
    epic: "min-w-40",
    key: "w-28 min-w-28",
    labels: "min-w-36",
    status: "min-w-32",
    title: "min-w-64",
};

/**
 * The List's results. Each column header sorts by it; the key opens the Task
 * in the panel, and so does a click anywhere on the row.
 */
export function ListTable({
    columns,
    labelsById,
    onOpenTask,
    onSort,
    openTaskId,
    sort,
    tasks,
}: ListTableProperties) {
    const { t } = useTranslation("board");

    return (
        <div
            aria-label={t("list.tableLabel")}
            className="w-full overflow-x-auto border border-border bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            role="region"
            // The region scrolls sideways: keyboard users reach it by Tab.
            tabIndex={0}
        >
            <table className="w-full border-collapse text-ui">
                <thead>
                    <tr className="border-b border-border">
                        {columns.map((column) => {
                            const active = sort.field === column;
                            const ariaSort = active
                                ? sort.direction === "asc"
                                    ? "ascending"
                                    : "descending"
                                : undefined;
                            const SortIcon = active
                                ? sort.direction === "asc"
                                    ? ArrowUp
                                    : ArrowDown
                                : ArrowUpDown;
                            return (
                                <th
                                    aria-sort={ariaSort}
                                    className={cn(
                                        "px-3 py-0 text-left font-normal whitespace-nowrap",
                                        COLUMN_CLASS[column]
                                    )}
                                    key={column}
                                    scope="col"
                                >
                                    <button
                                        className={cn(
                                            "-mx-1.5 inline-flex h-9 cursor-pointer items-center gap-1 px-1.5 text-meta font-medium tracking-[0.06em] text-muted-foreground uppercase outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                                            active && "text-foreground"
                                        )}
                                        onClick={() => onSort(column)}
                                        title={t("list.sortBy", {
                                            column: t(`list.columns.${column}`),
                                        })}
                                        type="button"
                                    >
                                        {t(`list.columns.${column}`)}
                                        <SortIcon
                                            aria-hidden
                                            className={cn(
                                                "size-3.5",
                                                !active && "opacity-40"
                                            )}
                                        />
                                    </button>
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {tasks.map((task) => (
                        <tr
                            aria-current={
                                task.id === openTaskId ? "true" : undefined
                            }
                            className={cn(
                                "cursor-pointer border-b border-border last:border-b-0 hover:bg-primary/8",
                                task.id === openTaskId && "bg-primary/10"
                            )}
                            key={task.id}
                            onClick={() => onOpenTask(task)}
                        >
                            {columns.map((column) => (
                                <td
                                    className={cn(
                                        "px-3 py-2 align-middle",
                                        COLUMN_CLASS[column]
                                    )}
                                    key={column}
                                >
                                    <ListCell
                                        column={column}
                                        labelsById={labelsById}
                                        onOpenTask={onOpenTask}
                                        task={task}
                                    />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function Empty() {
    return (
        <span aria-hidden className="text-muted-foreground">
            —
        </span>
    );
}

function formatDay(iso: string): string {
    return formatDeadline(toIsoDate(new Date(iso)), appLocale());
}

function initials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}

function ListCell({
    column,
    labelsById,
    onOpenTask,
    task,
}: {
    column: ListColumn;
    labelsById: ReadonlyMap<string, ProjectLabel>;
    onOpenTask: (task: ListTask) => void;
    task: ListTask;
}): ReactNode {
    const { t } = useTranslation("board");

    switch (column) {
        case "assignee": {
            if (!task.assignee) return <Empty />;
            return (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Avatar size="sm">
                        {task.assignee.avatarUrl ? (
                            <AvatarImage alt="" src={task.assignee.avatarUrl} />
                        ) : undefined}
                        <AvatarFallback className="text-meta">
                            {initials(task.assignee.name)}
                        </AvatarFallback>
                    </Avatar>
                    <span className="truncate">
                        {task.assignee.name || t("list.unknown")}
                    </span>
                </span>
            );
        }
        case "author": {
            return task.author ? (
                <span className="truncate">
                    {task.author.name || t("list.unknown")}
                </span>
            ) : (
                <Empty />
            );
        }
        case "board": {
            return (
                <span className="text-muted-foreground">{task.boardName}</span>
            );
        }
        case "created": {
            return (
                <span className="whitespace-nowrap tabular-nums">
                    {formatDay(task.createdAt)}
                </span>
            );
        }
        case "deadline": {
            if (!task.deadline) return <Empty />;
            const overdue = !task.isDone && isDeadlineOverdue(task.deadline);
            return (
                <span
                    className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap tabular-nums",
                        overdue && "text-destructive"
                    )}
                >
                    <Calendar aria-hidden className="size-3.5 shrink-0" />
                    {formatDeadline(task.deadline, appLocale())}
                    {overdue ? (
                        <span className="sr-only">
                            {t("filters.deadline.overdue")}
                        </span>
                    ) : undefined}
                </span>
            );
        }
        case "epic": {
            if (!task.epic) return <Empty />;
            return (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                    <EpicColorDot color={task.epic.color} />
                    <span className="truncate">{task.epic.title}</span>
                </span>
            );
        }
        case "estimate": {
            return task.estimate === undefined ? (
                <Empty />
            ) : (
                <span className="font-mono tabular-nums">{task.estimate}</span>
            );
        }
        case "key": {
            return (
                <button
                    aria-label={t("list.openTask", {
                        key: task.key,
                        title: task.title,
                    })}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={(event) => {
                        // The row opens the Task too: open it once.
                        event.stopPropagation();
                        onOpenTask(task);
                    }}
                    type="button"
                >
                    <TaskTypeIcon type={task.type} />
                    <span className="text-code text-muted-foreground">
                        {task.key}
                    </span>
                </button>
            );
        }
        case "labels": {
            const names = task.labelIds.flatMap((id) => {
                const label = labelsById.get(id);
                return label ? [label.name] : [];
            });
            if (names.length === 0) return <Empty />;
            return (
                <span className="flex flex-wrap gap-1">
                    {names.map((name) => (
                        <span
                            className="border border-border bg-muted px-1.5 py-0.5 text-meta"
                            key={name}
                        >
                            {name}
                        </span>
                    ))}
                </span>
            );
        }
        case "parent": {
            return task.parentKey ? (
                <span className="font-mono text-code text-muted-foreground">
                    {task.parentKey}
                </span>
            ) : (
                <Empty />
            );
        }
        case "priority": {
            if (!task.priority) return <Empty />;
            return (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                        aria-hidden
                        className={cn(
                            "size-2 shrink-0 rounded-full",
                            PRIORITY_DOT_CLASS[task.priority]
                        )}
                    />
                    {t(`priority.${task.priority}`)}
                </span>
            );
        }
        case "sprint": {
            if (task.sprintName) return <span>{task.sprintName}</span>;
            return task.type === "epic" ? (
                <Empty />
            ) : (
                <span className="text-muted-foreground">
                    {t("sprints.backlog")}
                </span>
            );
        }
        case "status": {
            return (
                <span className="inline-block max-w-full truncate border border-border bg-muted px-1.5 py-0.5 align-middle">
                    {columnDisplayName(
                        { id: task.status, name: task.columnName },
                        t
                    )}
                </span>
            );
        }
        case "title": {
            return (
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="wrap-break-word">{task.title}</span>
                    {task.archivedAt ? (
                        <span className="border border-border px-1.5 text-meta text-muted-foreground">
                            {t("list.archived")}
                        </span>
                    ) : undefined}
                </span>
            );
        }
        case "type": {
            return (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <TaskTypeIcon type={task.type} />
                    {t(`taskType.${task.type}`)}
                </span>
            );
        }
        case "updated": {
            return (
                <span className="whitespace-nowrap tabular-nums">
                    {formatDay(task.updatedAt)}
                </span>
            );
        }
    }
}
