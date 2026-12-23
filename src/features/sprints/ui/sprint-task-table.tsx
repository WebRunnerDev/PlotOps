import {
    type DragStartEvent,
    useDndMonitor,
    useDraggable,
    useDroppable,
} from "@dnd-kit/core";
import {
    type ColumnDef,
    getCoreRowModel,
    type OnChangeFn,
    type Row,
    type RowSelectionState,
    useReactTable,
} from "@tanstack/react-table";
import { Calendar, User } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { ProjectEpic, Task, TaskEstimate } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";

import { columnDisplayName } from "@/entities/board-column";
import { TaskLabelChips } from "@/features/labels/ui";
import { renderTemplate } from "@/features/sprints/lib/render-template";
import {
    selectRowRange,
    toggleRowSelection,
} from "@/features/sprints/model/backlog-row-selection";
import { BacklogEstimatePicker } from "@/features/sprints/ui/backlog-estimate-picker";
import {
    formatDeadline,
    isDeadlineOverdue,
    PRIORITY_DOT_CLASS,
    resolveCardEpic,
} from "@/features/tasks";
import { EpicBadge, TaskTypeIcon } from "@/features/tasks/ui";
import { appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/shadcn/ui/avatar";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/shared/shadcn/ui/table";
import { preloadRichTextEditor } from "@/shared/ui/rich-text-editor";

export const BACKLOG_DROP_ID = "drop:backlog";

export type BacklogTaskDragData = {
    sourceContainerId: string;
    taskId: string;
    taskIds: string[];
    tasks: Task[];
    type: "backlog-task";
};

type SprintTaskTableProperties = {
    canManage: boolean;
    /** Board columns — rows show the name of the Task's column as its status. */
    columns: ReadonlyArray<{ id: string; name: string }>;
    containerId: string;
    draggingTaskIds: string[];
    /** Project Epics — rows show the Task's (or its Parent's) Epic chip. */
    epicsById?: ReadonlyMap<string, ProjectEpic>;
    labels: ProjectLabel[];
    /** Inline Estimate editing (Manager+); read-only when omitted. */
    onEstimateChange?: (taskId: string, estimate: null | TaskEstimate) => void;
    onOpenTask?: (taskId: string) => void;
    onRowSelectionChange: OnChangeFn<RowSelectionState>;
    rowSelection: RowSelectionState;
    tasks: Task[];
};

const EPIC_DROP_PREFIX = "drop:epic:";

/** Droppable id for an Epic row in the Backlog Epics panel. */
export function epicDropId(epicId: string) {
    return `${EPIC_DROP_PREFIX}${epicId}`;
}

export function parseDropTarget(
    overId: null | number | string | undefined
): undefined | { kind: "backlog" | "sprint"; sprintId: null | string } {
    if (overId === undefined || overId === null) return undefined;
    const id = String(overId);
    if (id === BACKLOG_DROP_ID) {
        return { kind: "backlog", sprintId: null };
    }
    if (id.startsWith("drop:sprint:")) {
        return { kind: "sprint", sprintId: id.slice("drop:sprint:".length) };
    }
    return undefined;
}

/** Epic id when the drop landed on an Epic row, else undefined. */
export function parseEpicDropTarget(
    overId: null | number | string | undefined
): string | undefined {
    if (overId === undefined || overId === null) return undefined;
    const id = String(overId);
    return id.startsWith(EPIC_DROP_PREFIX)
        ? id.slice(EPIC_DROP_PREFIX.length)
        : undefined;
}

export function sprintDropId(sprintId: string) {
    return `drop:sprint:${sprintId}`;
}

export {
    sprintHeadingId,
    sprintSectionId,
} from "@/features/sprints/model/sprint-dom-ids";

/**
 * True from the start of a Task drag until the click that ends its pointer
 * press has been dispatched. dnd-kit swallows that click only for 50 ms after
 * the drag ends, so a drag cancelled with Escape and released later over the
 * row would open the Task. Module-level: one pointer drags at a time, and a
 * row that remounts in another Sprint must still see it.
 */
let dragReleaseClickPending = false;

function endDragReleaseGuard(event: Event) {
    globalThis.removeEventListener("pointerup", endDragReleaseGuard, true);
    globalThis.removeEventListener("pointercancel", endDragReleaseGuard, true);
    globalThis.removeEventListener("pointerdown", endDragReleaseGuard, true);
    if (event.type === "pointerup") {
        // The click follows pointerup in the same task; clear after it.
        setTimeout(() => {
            dragReleaseClickPending = false;
        }, 0);
        return;
    }
    // pointercancel: no click follows. pointerdown: the release was missed
    // (e.g. outside the window), and this new press must not be eaten.
    dragReleaseClickPending = false;
}

/** Set synchronously from dnd-kit's drag start, while the button is down. */
function guardDragReleaseClick(event: DragStartEvent) {
    const data = event.active.data.current as BacklogTaskDragData | undefined;
    if (data?.type !== "backlog-task" || dragReleaseClickPending) return;
    dragReleaseClickPending = true;
    globalThis.addEventListener("pointerup", endDragReleaseGuard, true);
    globalThis.addEventListener("pointercancel", endDragReleaseGuard, true);
    globalThis.addEventListener("pointerdown", endDragReleaseGuard, true);
}

const DRAG_RELEASE_MONITOR = { onDragStart: guardDragReleaseClick };

/** Ctrl/⌘ toggles one row; Shift selects a range from the anchor (BUG-307). */
type SelectClick = (rowId: string, mode: "range" | "toggle") => void;

export function SprintTaskTable({
    canManage,
    columns: boardColumns,
    containerId,
    draggingTaskIds,
    epicsById,
    labels,
    onEstimateChange,
    onOpenTask,
    onRowSelectionChange,
    rowSelection,
    tasks,
}: SprintTaskTableProperties) {
    const { t } = useTranslation("board");
    const { isOver, setNodeRef } = useDroppable({
        disabled: !canManage,
        id: containerId,
    });
    useDndMonitor(DRAG_RELEASE_MONITOR);

    const labelsById = useMemo(() => {
        const map = new Map<string, ProjectLabel>();
        for (const label of labels) {
            map.set(label.id, label);
        }
        return map;
    }, [labels]);

    const statusNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const column of boardColumns) {
            map.set(column.id, columnDisplayName(column, t));
        }
        return map;
    }, [boardColumns, t]);

    const canOpenTask = Boolean(onOpenTask);

    // Row last toggled in this list: where a Shift-click range starts.
    const rangeAnchor = useRef<string | undefined>(undefined);
    const handleSelectClick = useCallback<SelectClick>(
        (rowId, mode) => {
            const anchorId = rangeAnchor.current;
            rangeAnchor.current = rowId;
            onRowSelectionChange((previous) =>
                mode === "range"
                    ? selectRowRange({
                          anchorId,
                          orderedIds: tasks.map((task) => task.id),
                          selection: previous,
                          targetId: rowId,
                      })
                    : toggleRowSelection(previous, rowId)
            );
        },
        [onRowSelectionChange, tasks]
    );

    const locale = appLocale();
    // Rendered through renderTemplate: a cell renderer calls no hooks.
    const columns = useMemo<ColumnDef<Task>[]>(
        () => [
            {
                cell: ({ row }) =>
                    canManage ? (
                        <div
                            className="flex items-center"
                            data-no-row-activate
                            onClick={(event) => event.stopPropagation()}
                            // Capture: runs before the Checkbox's own toggle.
                            onClickCapture={(event) => {
                                if (!event.shiftKey) return;
                                event.preventDefault();
                                event.stopPropagation();
                                handleSelectClick(row.id, "range");
                            }}
                            onMouseDown={preventModifierTextSelection}
                            onPointerDown={(event) => event.stopPropagation()}
                        >
                            <Checkbox
                                aria-label={t("sprints.selectTask", {
                                    key: row.original.key,
                                })}
                                checked={row.getIsSelected()}
                                onCheckedChange={(checked) => {
                                    rangeAnchor.current = row.id;
                                    row.toggleSelected(checked === true);
                                }}
                            />
                        </div>
                    ) : null,
                enableSorting: false,
                header: ({ table }) =>
                    canManage ? (
                        <Checkbox
                            aria-label={t("sprints.selectAllInSection")}
                            checked={table.getIsAllPageRowsSelected()}
                            indeterminate={table.getIsSomePageRowsSelected()}
                            onCheckedChange={(checked) => {
                                table.toggleAllPageRowsSelected(
                                    checked === true
                                );
                            }}
                        />
                    ) : null,
                id: "select",
                size: 40,
            },
            {
                accessorKey: "key",
                cell: ({ row }) => (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                        <TaskTypeIcon
                            label={t(`taskType.${row.original.type}`)}
                            type={row.original.type}
                        />
                        {row.original.priority ? (
                            <span
                                aria-label={t(
                                    `priority.${row.original.priority}`
                                )}
                                className={cn(
                                    "size-1.5 shrink-0 rounded-full",
                                    PRIORITY_DOT_CLASS[row.original.priority]
                                )}
                                role="img"
                                title={t(`priority.${row.original.priority}`)}
                            />
                        ) : null}
                        <span className="truncate text-code text-muted-foreground">
                            {row.original.key}
                        </span>
                    </span>
                ),
                header: t("sprints.columnKey"),
                size: 120,
            },
            {
                accessorKey: "title",
                cell: ({ row }) => {
                    const epic = epicsById
                        ? resolveCardEpic(row.original, epicsById)
                        : undefined;
                    return (
                        <span className="flex min-w-0 items-center gap-2">
                            {canOpenTask ? (
                                // No onClick: the click bubbles to the row, which
                                // opens the Task and skips the click that ends a
                                // drag (isDragReleaseClick).
                                <button
                                    className="min-w-0 text-left text-ui hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:truncate"
                                    type="button"
                                >
                                    {row.original.title}
                                </button>
                            ) : (
                                <span className="min-w-0 text-ui sm:truncate">
                                    {row.original.title}
                                </span>
                            )}
                            {epic ? (
                                <EpicBadge
                                    className="max-w-40 shrink-0"
                                    color={epic.color}
                                    title={epic.title}
                                    tooltip={t("epics.cardBadge", {
                                        key: epic.key,
                                        title: epic.title,
                                    })}
                                />
                            ) : null}
                        </span>
                    );
                },
                header: t("sprints.columnTitle"),
            },
            {
                cell: ({ row }) => (
                    <span className="inline-block max-w-32 truncate border border-border bg-muted px-1.5 py-0.5 align-middle text-xs font-medium text-foreground">
                        {statusNameById.get(row.original.status) ??
                            row.original.status}
                    </span>
                ),
                header: t("sprints.columnStatus"),
                id: "status",
                size: 144,
            },
            {
                cell: ({ row }) =>
                    onEstimateChange ? (
                        <BacklogEstimatePicker
                            estimate={row.original.estimate}
                            onChange={(next) => {
                                onEstimateChange(row.original.id, next);
                            }}
                            taskKey={row.original.key}
                        />
                    ) : row.original.estimate === undefined ? (
                        <span className="text-meta text-muted-foreground">
                            —
                        </span>
                    ) : (
                        <span className="text-code tabular-nums">
                            {row.original.estimate}
                        </span>
                    ),
                header: t("sprints.columnEstimate"),
                id: "estimate",
                size: 64,
            },
            {
                cell: ({ row }) => {
                    const taskLabels = (row.original.labelIds ?? [])
                        .map((id) => labelsById.get(id))
                        .filter(
                            (label): label is ProjectLabel =>
                                label !== undefined
                        );
                    return taskLabels.length > 0 ? (
                        <TaskLabelChips labels={taskLabels} max={2} />
                    ) : (
                        <span className="text-meta text-muted-foreground">
                            —
                        </span>
                    );
                },
                header: t("sprints.columnLabels"),
                id: "labels",
                size: 160,
            },
            {
                cell: ({ row }) => {
                    const assigneeName = row.original.assignee?.name;
                    return (
                        <Avatar size="sm">
                            {row.original.assignee?.avatarUrl ? (
                                <AvatarImage
                                    alt={assigneeName ?? ""}
                                    src={row.original.assignee.avatarUrl}
                                />
                            ) : null}
                            <AvatarFallback className="text-meta">
                                {assigneeName ? (
                                    initials(assigneeName)
                                ) : (
                                    <User className="size-3" />
                                )}
                            </AvatarFallback>
                        </Avatar>
                    );
                },
                header: t("sprints.columnAssignee"),
                id: "assignee",
                size: 48,
            },
            {
                cell: ({ row }) => {
                    const deadline = row.original.deadline;
                    if (!deadline) {
                        return (
                            <span className="text-meta text-muted-foreground">
                                —
                            </span>
                        );
                    }
                    const overdue = isDeadlineOverdue(deadline);
                    return (
                        <span
                            className={cn(
                                "inline-flex items-center gap-1 text-code",
                                overdue
                                    ? "text-destructive"
                                    : "text-muted-foreground"
                            )}
                        >
                            <Calendar aria-hidden className="size-3 shrink-0" />
                            {formatDeadline(deadline, locale)}
                        </span>
                    );
                },
                header: t("sprints.columnDeadline"),
                id: "deadline",
                size: 100,
            },
        ],
        [
            canManage,
            canOpenTask,
            epicsById,
            handleSelectClick,
            labelsById,
            locale,
            onEstimateChange,
            statusNameById,
            t,
        ]
    );

    const table = useReactTable({
        columns,
        data: tasks,
        enableRowSelection: canManage,
        getCoreRowModel: getCoreRowModel(),
        getRowId: (row) => row.id,
        onRowSelectionChange,
        state: { rowSelection },
    });

    if (tasks.length === 0) {
        return (
            <div
                className={cn(
                    "m-3 flex flex-col items-start justify-center gap-2 border border-dashed border-border/70 px-4 py-10 transition-[border-color,background-color,transform,box-shadow] duration-300 ease-(--ease-out-expo)",
                    isOver &&
                        "scale-[1.01] border-primary bg-primary/8 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_25%,transparent)]"
                )}
                ref={setNodeRef}
            >
                <p className="text-ui text-muted-foreground">
                    {t("sprints.emptySection")}
                </p>
                {canManage ? (
                    <p
                        className={cn(
                            "text-meta transition-colors duration-300 ease-(--ease-out-expo)",
                            isOver ? "text-primary" : "text-muted-foreground"
                        )}
                    >
                        {t("sprints.dropHint")}
                    </p>
                ) : null}
            </div>
        );
    }

    const rows = table.getRowModel().rows;

    return (
        <div
            className={cn(
                "transition-[background-color,box-shadow] duration-300 ease-(--ease-out-expo)",
                isOver &&
                    "bg-primary/5 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
            )}
            ref={setNodeRef}
        >
            <ul className="divide-y divide-border sm:hidden">
                {rows.map((row) => (
                    <DraggableTaskCard
                        canManage={canManage}
                        containerId={containerId}
                        isDragging={draggingTaskIds.includes(row.id)}
                        key={row.id}
                        onOpenTask={onOpenTask}
                        onSelectClick={handleSelectClick}
                        row={row}
                        rowSelection={rowSelection}
                    />
                ))}
            </ul>

            <div className="hidden sm:block">
                <Table>
                    <TableHeader>
                        {table.getHeaderGroups().map((headerGroup) => (
                            <TableRow key={headerGroup.id}>
                                {headerGroup.headers.map((header) => (
                                    <TableHead
                                        key={header.id}
                                        // minWidth too: the Title cell is
                                        // w-full, which would squeeze the
                                        // sized columns to their content.
                                        style={
                                            header.column.getSize() === 150
                                                ? undefined
                                                : {
                                                      minWidth:
                                                          header.column.getSize(),
                                                      width: header.column.getSize(),
                                                  }
                                        }
                                    >
                                        {header.isPlaceholder
                                            ? null
                                            : renderTemplate(
                                                  header.column.columnDef
                                                      .header,
                                                  header.getContext()
                                              )}
                                    </TableHead>
                                ))}
                            </TableRow>
                        ))}
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => (
                            <DraggableTaskRow
                                canManage={canManage}
                                containerId={containerId}
                                isDragging={draggingTaskIds.includes(row.id)}
                                key={row.id}
                                onOpenTask={onOpenTask}
                                onSelectClick={handleSelectClick}
                                row={row}
                                rowSelection={rowSelection}
                            />
                        ))}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}

function DraggableTaskCard({
    canManage,
    containerId,
    isDragging,
    onOpenTask,
    onSelectClick,
    row,
    rowSelection,
}: {
    canManage: boolean;
    containerId: string;
    isDragging: boolean;
    onOpenTask?: (taskId: string) => void;
    onSelectClick: SelectClick;
    row: Row<Task>;
    rowSelection: RowSelectionState;
}) {
    const { canDrag, isSelected, listeners, setNodeRef } = useTaskDrag({
        canManage,
        containerId,
        row,
        rowSelection,
    });

    const cells = row.getVisibleCells();
    const selectCell = cells.find((cell) => cell.column.id === "select");
    const keyCell = cells.find((cell) => cell.column.id === "key");
    const titleCell = cells.find((cell) => cell.column.id === "title");
    const metaCells = cells.filter(
        (cell) =>
            cell.column.id !== "select" &&
            cell.column.id !== "key" &&
            cell.column.id !== "title"
    );

    return (
        <li
            className={cn(
                "flex min-w-0 flex-col gap-2 px-3 py-2.5",
                canDrag && "cursor-grab active:cursor-grabbing",
                onOpenTask && "hover:bg-muted/40",
                isDragging && "opacity-40",
                isSelected && "bg-muted/60"
            )}
            data-state={isSelected ? "selected" : undefined}
            onClick={(event) => {
                if (isDragReleaseClick(event)) return;
                const target = event.target;
                if (
                    target instanceof Element &&
                    target.closest("[data-no-row-activate]")
                ) {
                    return;
                }
                const selectMode = canManage
                    ? selectClickMode(event)
                    : undefined;
                if (selectMode) {
                    onSelectClick(row.id, selectMode);
                    return;
                }
                onOpenTask?.(row.id);
            }}
            onFocus={onOpenTask ? preloadRichTextEditor : undefined}
            onMouseDown={canManage ? preventModifierTextSelection : undefined}
            onPointerEnter={onOpenTask ? preloadRichTextEditor : undefined}
            ref={setNodeRef}
            {...(canDrag ? listeners : {})}
        >
            <div className="flex min-w-0 items-start gap-2">
                {selectCell ? (
                    <div
                        className="shrink-0 pt-0.5"
                        data-no-row-activate
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                    >
                        {renderTemplate(
                            selectCell.column.columnDef.cell,
                            selectCell.getContext()
                        )}
                    </div>
                ) : null}
                <div className="min-w-0 flex-1 space-y-1">
                    {keyCell
                        ? renderTemplate(
                              keyCell.column.columnDef.cell,
                              keyCell.getContext()
                          )
                        : null}
                    {titleCell ? (
                        <div className="min-w-0 text-ui wrap-break-word">
                            {renderTemplate(
                                titleCell.column.columnDef.cell,
                                titleCell.getContext()
                            )}
                        </div>
                    ) : null}
                </div>
            </div>
            {metaCells.length > 0 ? (
                <div
                    className={cn(
                        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1",
                        selectCell && "pl-8"
                    )}
                >
                    {metaCells.map((cell) => (
                        <div
                            className="min-w-0 shrink-0"
                            key={cell.id}
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                        >
                            {renderTemplate(
                                cell.column.columnDef.cell,
                                cell.getContext()
                            )}
                        </div>
                    ))}
                </div>
            ) : null}
        </li>
    );
}

function DraggableTaskRow({
    canManage,
    containerId,
    isDragging,
    onOpenTask,
    onSelectClick,
    row,
    rowSelection,
}: {
    canManage: boolean;
    containerId: string;
    isDragging: boolean;
    onOpenTask?: (taskId: string) => void;
    onSelectClick: SelectClick;
    row: Row<Task>;
    rowSelection: RowSelectionState;
}) {
    const { canDrag, isSelected, listeners, setNodeRef } = useTaskDrag({
        canManage,
        containerId,
        row,
        rowSelection,
    });

    return (
        <TableRow
            className={cn(
                canDrag && "cursor-grab active:cursor-grabbing",
                onOpenTask && "hover:bg-muted/40",
                isDragging && "opacity-40",
                isSelected && "bg-muted/60"
            )}
            data-state={isSelected ? "selected" : undefined}
            onClick={(event) => {
                if (isDragReleaseClick(event)) return;
                const target = event.target;
                if (
                    target instanceof Element &&
                    target.closest("[data-no-row-activate]")
                ) {
                    return;
                }
                const selectMode = canManage
                    ? selectClickMode(event)
                    : undefined;
                if (selectMode) {
                    onSelectClick(row.id, selectMode);
                    return;
                }
                onOpenTask?.(row.id);
            }}
            onFocus={onOpenTask ? preloadRichTextEditor : undefined}
            onMouseDown={canManage ? preventModifierTextSelection : undefined}
            onPointerEnter={onOpenTask ? preloadRichTextEditor : undefined}
            ref={setNodeRef}
        >
            {row.getVisibleCells().map((cell) => {
                const isSelectColumn = cell.column.id === "select";
                return (
                    <TableCell
                        className={cn(
                            isSelectColumn && "cursor-default",
                            // The Title takes the width the other columns
                            // leave and truncates, so a long Title never
                            // pushes the table wider than its Sprint card.
                            cell.column.id === "title" && "w-full max-w-0"
                        )}
                        data-no-row-activate={isSelectColumn ? true : undefined}
                        key={cell.id}
                        onClick={
                            isSelectColumn
                                ? (event) => event.stopPropagation()
                                : undefined
                        }
                        onPointerDown={
                            isSelectColumn
                                ? (event) => event.stopPropagation()
                                : undefined
                        }
                        {...(canDrag && !isSelectColumn ? listeners : {})}
                    >
                        {renderTemplate(
                            cell.column.columnDef.cell,
                            cell.getContext()
                        )}
                    </TableCell>
                );
            })}
        </TableRow>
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

/** Mouse click that ended a drag's press; keyboard clicks (detail 0) never are. */
function isDragReleaseClick(event: React.MouseEvent) {
    return dragReleaseClickPending && event.detail !== 0;
}

/**
 * Shift-press would select the page's text between the two rows; Firefox
 * selects the table cell on a Ctrl-press (BUG-307).
 */
function preventModifierTextSelection(event: React.MouseEvent) {
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
        event.preventDefault();
    }
}

/** Modifier click on a row selects instead of opening the Task. */
function selectClickMode(
    event: React.MouseEvent
): "range" | "toggle" | undefined {
    if (event.shiftKey) return "range";
    if (event.ctrlKey || event.metaKey) return "toggle";
    return undefined;
}

function useTaskDrag({
    canManage,
    containerId,
    row,
    rowSelection,
}: {
    canManage: boolean;
    containerId: string;
    row: Row<Task>;
    rowSelection: RowSelectionState;
}) {
    const isSelected = row.getIsSelected();
    const canDrag = canManage;
    const selectedIds = Object.keys(rowSelection).filter(
        (id) => rowSelection[id]
    );
    const dragTaskIds =
        isSelected && selectedIds.length > 0 ? selectedIds : [row.id];
    // dnd-kit's `attributes` (role="button", tabIndex, keyboard-drag hints) are
    // left off: the Backlog has no KeyboardSensor, so they made each row a
    // focus stop that did nothing, wrapped around the title button (#440).
    // Keyboard users open a Task through that button; keyboard drag is #439.
    const { listeners, setNodeRef } = useDraggable({
        data: {
            sourceContainerId: containerId,
            taskId: row.id,
            taskIds: dragTaskIds,
            tasks: [row.original],
            type: "backlog-task",
        } satisfies BacklogTaskDragData,
        disabled: !canDrag,
        id: row.id,
    });

    return {
        canDrag,
        isSelected,
        listeners,
        setNodeRef,
    };
}
