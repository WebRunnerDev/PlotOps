import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Calendar,
    MessageSquare,
} from "lucide-react";
import {
    type ReactNode,
    type RefObject,
    useEffect,
    useRef,
    useState,
} from "react";
import { useTranslation } from "react-i18next";

import type { ProjectLabel } from "@/features/labels";
import type {
    ListColumn,
    ListCommentMatch,
    ListSort,
    ListTask,
} from "@/features/list";

import { columnDisplayName } from "@/entities/board-column";
import { splitSnippetHits } from "@/features/list";
import {
    formatDeadline,
    isDeadlineOverdue,
    PRIORITY_DOT_CLASS,
    useTaskDrawerPreferencesStore,
} from "@/features/tasks";
import { EpicColorDot, TaskTypeIcon } from "@/features/tasks/ui";
import {
    appLocale,
    formatAbsoluteTime,
    formatRelativeTime,
} from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import {
    isListEditableColumn,
    type ListCellEdit,
    type ListEditableColumn,
} from "@/widgets/list-page/lib/list-cell-edit";
import {
    formatListDay,
    listInitials,
} from "@/widgets/list-page/lib/list-cell-format";

import { type ListCellChoices, ListCellEditor } from "./list-cell-editor";

/** What the List's editable cells need. */
type ListTableCellEdit = {
    choices: ListCellChoices;
    /** Whether the viewer may change this cell of this row. */
    editable: (column: ListColumn, task: ListTask) => boolean;
    isSaving: (taskId: string, column: ListEditableColumn) => boolean;
    onEdit: (task: ListTask, edit: ListCellEdit) => void;
};

type ListTableProperties = {
    /** Cells the viewer changes in place; absent when they can change none. */
    cellEdit?: ListTableCellEdit;
    columns: ListColumn[];
    labelsById: ReadonlyMap<string, ProjectLabel>;
    /**
     * Rows a cell edit took out of the query: dimmed and marked, in place,
     * until the List refreshes.
     */
    noLongerMatchingIds: ReadonlySet<string>;
    onOpenTask: (task: ListTask) => void;
    onSort: (column: ListColumn) => void;
    /** The Task open in the panel, highlighted in place. */
    openTaskId?: string;
    /** The search text, marked in Comment snippets. */
    searchText: string;
    /** Rows to pick for a bulk action; absent when the viewer can change none. */
    selection?: ListTableSelection;
    sort: ListSort;
    tasks: ListTask[];
};

/** The ticks of the List's first column. */
type ListTableSelection = {
    /** Every row shown is ticked, or as many as one bulk action takes. */
    allTicked: boolean;
    /** As many rows are ticked as one bulk action takes. */
    atLimit: boolean;
    /** A bulk action runs: no tick changes. */
    disabled: boolean;
    /** Most rows one bulk action takes. */
    limit: number;
    onToggle: (task: ListTask) => void;
    /** Tick the rows shown, up to the limit, or untick all. */
    onToggleShown: () => void;
    selectedIds: ReadonlySet<string>;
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
 * in the panel, and so does a click anywhere on the row but in a cell the
 * viewer can change: that one opens its field's picker.
 */
export function ListTable({
    cellEdit,
    columns,
    labelsById,
    noLongerMatchingIds,
    onOpenTask,
    onSort,
    openTaskId,
    searchText,
    selection,
    sort,
    tasks,
}: ListTableProperties) {
    const { t } = useTranslation("board");
    const drawerSide = useTaskDrawerPreferencesStore(
        (state) => state.drawerSide
    );
    const regionReference = useRef<HTMLDivElement>(null);
    const bodyReference = useRef<HTMLTableSectionElement>(null);
    const moreRight = useMoreContentRight(regionReference);

    // The bottom drawer covers the lower part of the page: bring the opened
    // row up under the top bar so it stays in sight above the drawer.
    useEffect(() => {
        if (!openTaskId || drawerSide !== "bottom") return;
        const frame = globalThis.requestAnimationFrame(() => {
            const row = bodyReference.current?.querySelector<HTMLElement>(
                `[data-task-id="${CSS.escape(openTaskId)}"]`
            );
            const reduceMotion = globalThis.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches;
            row?.scrollIntoView({
                behavior: reduceMotion ? "auto" : "smooth",
                block: "start",
            });
        });
        return () => globalThis.cancelAnimationFrame(frame);
    }, [drawerSide, openTaskId]);

    return (
        <div className="relative">
            <div
                aria-label={t("list.tableLabel")}
                className="relative w-full overflow-x-auto border border-border bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                ref={regionReference}
                role="region"
                // The region scrolls sideways: keyboard users reach it by Tab.
                tabIndex={0}
            >
                <table className="w-full border-collapse text-ui">
                    <thead>
                        <tr className="border-b border-border">
                            {selection ? (
                                <SelectShownCell selection={selection} />
                            ) : undefined}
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
                    <tbody ref={bodyReference}>
                        {tasks.map((task) => {
                            const open = task.id === openTaskId;
                            const selected =
                                selection?.selectedIds.has(task.id) === true;
                            const noLongerMatches = noLongerMatchingIds.has(
                                task.id
                            );
                            return (
                                <tr
                                    aria-current={open ? "true" : undefined}
                                    className={cn(
                                        "scroll-mt-28 cursor-pointer border-b border-border last:border-b-0",
                                        // Open: a stronger fill than hover and a
                                        // primary bar on the leading edge.
                                        open
                                            ? "bg-primary/15"
                                            : selected
                                              ? "bg-primary/8 hover:bg-primary/12"
                                              : "hover:bg-primary/8"
                                    )}
                                    data-no-longer-matches={
                                        noLongerMatches || undefined
                                    }
                                    data-task-id={task.id}
                                    key={task.id}
                                    onClick={() => onOpenTask(task)}
                                >
                                    {selection ? (
                                        <SelectRowCell
                                            open={open}
                                            selected={selected}
                                            selection={selection}
                                            task={task}
                                        />
                                    ) : undefined}
                                    {columns.map((column) => {
                                        const cellClass = cn(
                                            COLUMN_CLASS[column],
                                            open &&
                                                "first:shadow-[inset_3px_0_0_0_var(--primary)]",
                                            // Dimmed by colour, not opacity, so
                                            // the text keeps 4.5:1; the title
                                            // carries the mark.
                                            noLongerMatches &&
                                                column !== "title" &&
                                                "text-muted-foreground"
                                        );
                                        const content = (
                                            <ListCell
                                                column={column}
                                                labelsById={labelsById}
                                                noLongerMatches={
                                                    noLongerMatches
                                                }
                                                onOpenTask={onOpenTask}
                                                searchText={searchText}
                                                task={task}
                                            />
                                        );
                                        return cellEdit &&
                                            isListEditableColumn(column) &&
                                            cellEdit.editable(column, task) ? (
                                            <ListCellEditor
                                                choices={cellEdit.choices}
                                                className={cellClass}
                                                column={column}
                                                key={column}
                                                onEdit={(edit) =>
                                                    cellEdit.onEdit(task, edit)
                                                }
                                                saving={cellEdit.isSaving(
                                                    task.id,
                                                    column
                                                )}
                                                task={task}
                                            >
                                                {content}
                                            </ListCellEditor>
                                        ) : (
                                            <td
                                                className={cn(
                                                    "px-3 py-2 align-middle",
                                                    cellClass
                                                )}
                                                key={column}
                                            >
                                                {content}
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {moreRight ? (
                // More columns lie to the right: fade the edge.
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-y-px right-px w-10 bg-linear-to-l from-card to-transparent"
                />
            ) : undefined}
        </div>
    );
}

/**
 * Why a Comment matched: a label, who wrote the Comment and when, and its
 * text around the hit. Opening the row opens the Task on this Comment.
 */
function CommentMatch({
    match,
    searchText,
}: {
    match: ListCommentMatch;
    searchText: string;
}) {
    const { t } = useTranslation("board");
    const locale = appLocale();
    const authorName = match.authorName ?? t("members.unknownUser");
    return (
        <span className="flex min-w-0 basis-full flex-col gap-1 text-muted-foreground">
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-meta">
                <span className="inline-flex items-center gap-1">
                    <MessageSquare aria-hidden className="size-3.5 shrink-0" />
                    {t("list.commentMatch")}
                </span>
                {/* Each dot goes with what follows it, so a wrap carries it along. */}
                <span className="inline-flex max-w-48 min-w-0 gap-1.5">
                    <span aria-hidden>·</span>
                    <span className="truncate" title={authorName}>
                        {authorName}
                    </span>
                </span>
                <span className="inline-flex gap-1.5 whitespace-nowrap">
                    <span aria-hidden>·</span>
                    <time
                        dateTime={match.createdAt}
                        title={formatAbsoluteTime(match.createdAt, locale)}
                    >
                        {formatRelativeTime(match.createdAt, locale)}
                    </time>
                </span>
            </span>
            <span className="line-clamp-2 text-ui wrap-break-word">
                {splitSnippetHits(match.snippet, searchText).map(
                    (part, index) =>
                        part.hit ? (
                            <mark
                                className="bg-primary/20 text-foreground"
                                key={index}
                            >
                                {part.text}
                            </mark>
                        ) : (
                            <span key={index}>{part.text}</span>
                        )
                )}
            </span>
        </span>
    );
}

function Empty() {
    return (
        <span aria-hidden className="text-muted-foreground">
            —
        </span>
    );
}

function ListCell({
    column,
    labelsById,
    noLongerMatches,
    onOpenTask,
    searchText,
    task,
}: {
    column: ListColumn;
    labelsById: ReadonlyMap<string, ProjectLabel>;
    /** A cell edit took the row out of the query: the title says so. */
    noLongerMatches: boolean;
    onOpenTask: (task: ListTask) => void;
    searchText: string;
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
                            {listInitials(task.assignee.name)}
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
                    {formatListDay(task.createdAt)}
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
                        {
                            id: task.status,
                            name: task.columnName ?? task.status,
                        },
                        t
                    )}
                </span>
            );
        }
        case "title": {
            return (
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                        className={cn(
                            "wrap-break-word",
                            noLongerMatches && "text-muted-foreground"
                        )}
                    >
                        {task.title}
                    </span>
                    {noLongerMatches ? (
                        <span
                            className="border border-dashed border-border px-1.5 text-meta text-muted-foreground"
                            title={t("list.cell.noLongerMatchesHint")}
                        >
                            {t("list.cell.noLongerMatches")}
                        </span>
                    ) : undefined}
                    {task.archivedAt ? (
                        <span className="border border-border px-1.5 text-meta text-muted-foreground">
                            {t("list.archived")}
                        </span>
                    ) : undefined}
                    {task.commentMatch ? (
                        <CommentMatch
                            match={task.commentMatch}
                            searchText={searchText}
                        />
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
                    {formatListDay(task.updatedAt)}
                </span>
            );
        }
    }
}

/**
 * A row's tick. The whole cell toggles it, so a near miss does not open the
 * Task; past the limit, an unticked row cannot be ticked.
 */
function SelectRowCell({
    open,
    selected,
    selection,
    task,
}: {
    open: boolean;
    selected: boolean;
    selection: ListTableSelection;
    task: ListTask;
}) {
    const { t } = useTranslation("board");
    const disabled = selection.disabled || (selection.atLimit && !selected);
    return (
        <td
            className={cn(
                "w-10 cursor-default px-3 py-2 align-middle",
                open && "shadow-[inset_3px_0_0_0_var(--primary)]"
            )}
            onClick={(event) => {
                event.stopPropagation();
                if (!disabled) selection.onToggle(task);
            }}
        >
            <Checkbox
                aria-label={t("list.bulk.selectRow", { key: task.key })}
                checked={selected}
                disabled={disabled}
                onCheckedChange={() => selection.onToggle(task)}
                onClick={(event) => event.stopPropagation()}
                title={
                    selection.atLimit && !selected
                        ? t("list.bulk.limit", { cap: selection.limit })
                        : undefined
                }
            />
        </td>
    );
}

/** The head of the ticks' column: tick the rows shown, or untick all. */
function SelectShownCell({ selection }: { selection: ListTableSelection }) {
    const { t } = useTranslation("board");
    return (
        <th className="w-10 px-3 py-0 text-left" scope="col">
            <Checkbox
                aria-label={t("list.bulk.selectShown", {
                    cap: selection.limit,
                })}
                checked={selection.allTicked}
                disabled={selection.disabled}
                indeterminate={
                    selection.selectedIds.size > 0 && !selection.allTicked
                }
                onCheckedChange={selection.onToggleShown}
                title={t("list.bulk.selectShown", { cap: selection.limit })}
            />
        </th>
    );
}

/**
 * Whether a sideways-scrolling region has content past its right edge; it
 * follows scrolling and any resize of the region or of what it holds.
 */
function useMoreContentRight(
    regionReference: RefObject<HTMLDivElement | null>
): boolean {
    const [moreRight, setMoreRight] = useState(false);
    useEffect(() => {
        const region = regionReference.current;
        if (!region) return;
        const update = () => {
            setMoreRight(
                region.scrollLeft + region.clientWidth < region.scrollWidth - 1
            );
        };
        update();
        region.addEventListener("scroll", update, { passive: true });
        const observer = new ResizeObserver(update);
        observer.observe(region);
        if (region.firstElementChild)
            observer.observe(region.firstElementChild);
        return () => {
            region.removeEventListener("scroll", update);
            observer.disconnect();
        };
    }, [regionReference]);
    return moreRight;
}
