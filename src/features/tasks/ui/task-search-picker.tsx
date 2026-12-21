import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Task } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";

import { useColumnsByBoardId, useProjectBoards } from "@/features/boards";
import {
    doneColumnIdSet,
    resolveHideCompletedTasks,
} from "@/features/tasks/lib/board-completed-visibility";
import { resolveColumnStatus } from "@/features/tasks/lib/column-status";
import {
    type BoardTaskFilters,
    EMPTY_BOARD_FILTERS,
    filterTasks,
} from "@/features/tasks/lib/filter-tasks";
import { matchesTaskSearchQuery } from "@/features/tasks/lib/search-tasks";
import {
    type BoardFilterBoard,
    type BoardFilterPerson,
    BoardTaskFiltersBar,
} from "@/features/tasks/ui/board-task-filters";
import { ColumnStatusLabel } from "@/features/tasks/ui/column-status-label";
import {
    resolveQueryLoadView,
    toQueryLoad,
} from "@/shared/lib/query-load-view";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
} from "@/shared/shadcn/ui/combobox";

type TaskSearchPickerProperties = {
    boards?: BoardFilterBoard[];
    currentBoardId?: string;
    disabled?: boolean;
    emptyText: string;
    items: Task[];
    labels: ProjectLabel[];
    onSelect: (task: Task) => void;
    people: BoardFilterPerson[];
    placeholder: string;
    projectId: string;
};

const NO_TASKS: Task[] = [];

/** Project-wide Task combobox with Board facet filters inside the popup. */
export function TaskSearchPicker({
    boards = [],
    currentBoardId,
    disabled = false,
    emptyText,
    items,
    labels,
    onSelect,
    people,
    placeholder,
    projectId,
}: TaskSearchPickerProperties) {
    const { t } = useTranslation("board");
    const [filters, setFilters] =
        useState<BoardTaskFilters>(EMPTY_BOARD_FILTERS);
    const [hideCompleted, setHideCompleted] = useState(false);
    const emptySelection: null | Task = null;

    const boardNameById = useMemo(
        () => new Map(boards.map((board) => [board.id, board.name])),
        [boards]
    );

    const boardsQuery = useProjectBoards(projectId);
    const columnsApi = useColumnsByBoardId(projectId, boards);
    const { columnsByBoardId } = columnsApi;
    // The columns map is keyed by the Boards: without them it is empty too.
    const columnsLoad = resolveQueryLoadView({
        boards: toQueryLoad(boardsQuery),
        columns: columnsApi.load,
    }).kind;

    const doneColumnIds = useMemo(() => {
        const ids = new Set<string>();
        for (const columns of columnsByBoardId.values()) {
            for (const columnId of doneColumnIdSet(columns)) {
                ids.add(columnId);
            }
        }
        return ids;
    }, [columnsByBoardId]);

    // Hide completed waits for the columns that tell Done (TASK-322).
    const view = useMemo(
        () =>
            resolveHideCompletedTasks(filterTasks(items, filters), {
                columnsLoad,
                doneColumnIds,
                hideCompleted,
            }),
        [columnsLoad, doneColumnIds, filters, hideCompleted, items]
    );
    const filteredItems = view.kind === "ready" ? view.tasks : NO_TASKS;

    return (
        <Combobox
            disabled={disabled}
            filter={(item, query) => {
                if (!item) return false;
                const boardName = boardNameById.get(item.boardId) ?? "";
                return matchesTaskSearchQuery(item, query, [boardName]);
            }}
            isItemEqualToValue={(left: null | Task, right: null | Task) =>
                left?.id === right?.id
            }
            items={filteredItems}
            itemToStringLabel={(item: null | Task) => {
                if (!item) return "";
                const boardName = boardNameById.get(item.boardId) ?? "";
                return boardName
                    ? `${item.key} ${item.title} ${boardName}`
                    : `${item.key} ${item.title}`;
            }}
            onOpenChange={(open, details) => {
                if (!open && isFilterMenuInteraction(details)) {
                    details.cancel();
                }
            }}
            onValueChange={(value: null | Task) => {
                if (value) onSelect(value);
            }}
            value={emptySelection}
        >
            <ComboboxInput
                aria-label={placeholder}
                className="h-8 w-full font-mono text-code"
                placeholder={placeholder}
            />
            <ComboboxContent>
                <div
                    className="flex shrink-0 border-b border-border px-2 py-1.5"
                    onMouseDown={(event) => {
                        event.preventDefault();
                    }}
                >
                    <BoardTaskFiltersBar
                        boards={boards}
                        compact
                        filters={filters}
                        hideCompleted={hideCompleted}
                        labels={labels}
                        menuModal={false}
                        onChange={setFilters}
                        onHideCompletedChange={setHideCompleted}
                        people={people}
                    />
                </div>
                <ComboboxEmpty>
                    {view.kind === "ready" ? emptyText : null}
                    {view.kind === "loading" ? t("common:loading") : null}
                    {view.kind === "error" ? (
                        <span className="flex flex-col items-center gap-2">
                            {t("columns.loadFailed")}
                            <Button
                                onClick={() => {
                                    void columnsApi.refetch();
                                }}
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                }}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {t("taskLinks.retry")}
                            </Button>
                        </span>
                    ) : null}
                </ComboboxEmpty>
                <ComboboxList>
                    {(item: Task) => {
                        const status = resolveColumnStatus(
                            columnsByBoardId,
                            columnsLoad,
                            item
                        );
                        const showOtherBoard =
                            currentBoardId != undefined &&
                            item.boardId !== currentBoardId;

                        return (
                            <ComboboxItem key={item.id} value={item}>
                                <span className="shrink-0 font-mono text-meta text-muted-foreground">
                                    {item.key}
                                </span>
                                <span className="min-w-0 flex-1 truncate">
                                    {item.title}
                                </span>
                                <div className="ml-auto flex shrink-0 items-center gap-2">
                                    <ColumnStatusLabel
                                        className="max-w-28 truncate text-meta text-muted-foreground"
                                        status={status}
                                        storedStatus={item.status}
                                    />
                                    {showOtherBoard ? (
                                        <span className="max-w-24 truncate font-mono text-meta text-muted-foreground">
                                            {boardNameById.get(item.boardId) ??
                                                t("taskLinks.otherBoard")}
                                        </span>
                                    ) : undefined}
                                </div>
                            </ComboboxItem>
                        );
                    }}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}

function isFilterMenuInteraction(details: {
    event: Event;
    reason: string;
}): boolean {
    if (details.reason === "escape-key" || details.reason === "item-press") {
        return false;
    }

    const nodes: Array<EventTarget | null> = [details.event.target];
    if (details.event instanceof FocusEvent) {
        nodes.push(details.event.relatedTarget);
    }

    return nodes.some((node) => {
        if (!(node instanceof Element)) return false;
        return Boolean(
            node.closest("[data-slot=dropdown-menu-content]") ||
            node.closest("[data-slot=dropdown-menu-trigger]")
        );
    });
}
