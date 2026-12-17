import { useNavigate } from "@tanstack/react-router";
import { Columns3, SearchX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";
import { toast } from "sonner";

import type { ListBulkRevert } from "@/widgets/list-page/lib/list-bulk-undo";

import { useTaskPeekStore, useTasksUiStore } from "@/entities/task";
import { useAuth } from "@/features/auth";
import { GUEST_SEED_ACTOR_ID, isGuest } from "@/features/guest-mode";
import { useProjectLabels } from "@/features/labels";
import {
    DEFAULT_LIST_QUERY,
    findRemovedReferences,
    hasListReferences,
    LIST_COLUMNS,
    LIST_FIXED_COLUMNS,
    type ListColumn,
    type ListCondition,
    listPageRows,
    type ListPageSearch,
    type ListQuery,
    listResultsKey,
    type ListTask,
    mapListConditions,
    type RemovedReference,
    resolveListView,
    rowMatchesListQuery,
    type SavedFilter,
    savedFilterPermissions,
    type SavedFilterVisibility,
    toListPageSearch,
    toListSearch,
    toStoredListSearch,
    useListTasks,
    useRefreshList,
    useSavedFilters,
    withoutRemovedReferences,
} from "@/features/list";
import {
    useProject,
    useProjectAccess,
    useProjectPeople,
} from "@/features/projects";
import { toIsoDate } from "@/features/tasks";
import { resolveQueryLoadView } from "@/shared/lib/query-load-view";
import { Alert, AlertDescription, AlertTitle } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/shared/shadcn/ui/empty";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { doneColumnConflict } from "@/widgets/list-page/lib/done-column-conflict";
import {
    LIST_BULK_LIMIT,
    type ListBulkAction,
    type ListBulkResult,
    skippedToSelect,
} from "@/widgets/list-page/lib/list-bulk-action";
import {
    editedListRow,
    type ListCellEdit,
    listCellEditable,
} from "@/widgets/list-page/lib/list-cell-edit";
import { resolveOpenSavedFilter } from "@/widgets/list-page/lib/open-saved-filter";
import { savedFilterWriteFailedMessage } from "@/widgets/list-page/lib/saved-filter-messages";
import { useListBulkActions } from "@/widgets/list-page/model/use-list-bulk-actions";
import { useListCellEdit } from "@/widgets/list-page/model/use-list-cell-edit";
import { useListOptions } from "@/widgets/list-page/model/use-list-options";

import { ListBulkBar } from "./list-bulk-bar";
import { ListBulkResultAlert } from "./list-bulk-result";
import { ListQueryBar } from "./list-query-bar";
import { ListTable } from "./list-table";
import { SavedFilterBar } from "./saved-filter-bar";
import { SavedFilterDialog } from "./saved-filter-dialog";

/** Which Saved filter dialog is open. */
type FilterDialog = "create" | "delete" | "edit" | undefined;

type ListPageProperties = {
    projectId: string;
    /** The route's search params: the List query and the open Saved filter. */
    search: ListPageSearch;
};

const NO_TASKS: ListTask[] = [];
const NOTHING_SELECTED: ReadonlySet<string> = new Set();
const NOTHING_EDITED: ReadonlySet<string> = new Set();
/** A bulk action's result: a newer one replaces it. */
const BULK_TOAST_ID = "list-bulk";
/** An undo's progress, then its result. */
const UNDO_TOAST_ID = "list-bulk-undo";
/** Until the List knows what is gone, no condition reads as removed. */
const NOTHING_REMOVED: ReadonlyArray<RemovedReference | undefined> = [];
const SKELETON_ROWS = 8;

/** Sorting by these starts with the largest / newest value. */
const DESCENDING_FIRST = new Set<ListColumn>([
    "created",
    "estimate",
    "priority",
    "updated",
]);

/**
 * List — every Task of one Project across its Boards, filtered by a query
 * held in the URL, or by a Saved filter the URL names. A row opens the Task
 * in the panel; the results stay put. A cell the viewer's Role may change
 * opens its picker instead: the row takes the new value at once and, when it
 * no longer meets the query, stays marked until the List refreshes. A
 * condition naming something gone is struck on its chip and left out of the
 * query that runs.
 */
export function ListPage({ projectId, search }: ListPageProperties) {
    const { t } = useTranslation("board");
    const navigate = useNavigate();
    const { user } = useAuth();
    const { data: project } = useProject(projectId);
    const access = useProjectAccess(projectId);
    const canRead = access.isSettled && !access.isError && access.canView;
    const saved = useSavedFilters(projectId, canRead);
    const filtersView = resolveQueryLoadView({ filters: saved.load });
    // The filter this page is deleting: gone from the cache before the URL
    // drops it, it is not "not found".
    const [deletingId, setDeletingId] = useState<string>();
    const openFilter = resolveOpenSavedFilter({
        deletingId,
        filterId: search.filter,
        filters: saved.filters,
        view: filtersView,
    });
    const filter = openFilter.kind === "open" ? openFilter.filter : undefined;
    // The URL names a filter that is not here yet: the List waits for it, and
    // nothing edits the query meanwhile (an edit would drop the filter).
    const filterHeld =
        openFilter.kind === "loading" || openFilter.kind === "failed";
    const view = useMemo(
        () => resolveListView(search, filter),
        [filter, search]
    );
    const query = view.query;
    const options = useListOptions(projectId);
    const live = options.live;
    const removed = useMemo(
        () =>
            live
                ? findRemovedReferences(query.conditions, live)
                : NOTHING_REMOVED,
        [live, query.conditions]
    );
    const hasRemoved = removed.some((item) => item !== undefined);
    // What runs: the query without what is gone. Until the List knows what
    // is gone, a query naming things waits, so no wrong rows flash by.
    const appliedQuery = useMemo(
        () => (live ? withoutRemovedReferences(query, live) : query),
        [live, query]
    );
    const waitingForLive =
        !live &&
        options.liveLoad === "loading" &&
        hasListReferences(query.conditions);
    const results = useListTasks(
        projectId,
        appliedQuery,
        canRead && !filterHeld && !waitingForLive
    );
    const refreshList = useRefreshList(projectId);
    const tasks = useMemo(
        () => (results.data ? listPageRows(results.data.pages) : NO_TASKS),
        [results.data]
    );
    const bulk = useListBulkActions(projectId);
    // Set while an action or an undo runs; an undo is started from a toast
    // made by an earlier render, whose `bulk.progress` is out of date.
    const bulkBusy = useRef(false);
    const [selectedIds, setSelectedIds] =
        useState<ReadonlySet<string>>(NOTHING_SELECTED);
    // A bulk result belongs to the results it ran on: another query hides it.
    const [bulkRun, setBulkRun] = useState<{
        result: ListBulkResult;
        resultsKey: string;
        /** How to put back what the action changed; empty after an undo. */
        undo: readonly ListBulkRevert[];
        /** The result of an undo, not of the action. */
        undone: boolean;
    }>();
    const resultsKey = JSON.stringify(listResultsKey(query));
    const shownRun = bulkRun?.resultsKey === resultsKey ? bulkRun : undefined;
    const cellEdit = useListCellEdit(projectId);
    const people = useProjectPeople(projectId);
    // Rows changed in a cell since these results loaded: one that no longer
    // meets the query stays, marked, until the List refreshes and drops it.
    const [edited, setEdited] = useState<{
        ids: ReadonlySet<string>;
        resultsKey: string;
    }>();
    const editedIds =
        edited?.resultsKey === resultsKey ? edited.ids : NOTHING_EDITED;
    const today = toIsoDate(new Date());
    const noLongerMatchingIds = useMemo(
        () =>
            new Set(
                tasks
                    .filter(
                        (task) =>
                            editedIds.has(task.id) &&
                            !rowMatchesListQuery(task, appliedQuery, today)
                    )
                    .map((task) => task.id)
            ),
        [appliedQuery, editedIds, tasks, today]
    );
    // Said to screen readers: the mark on the row is only seen.
    const [leftQueryNotice, setLeftQueryNotice] = useState("");
    const bulkResult = shownRun?.result;
    const shownUndo = shownRun?.undo ?? [];

    // A selected row the results no longer hold (another query, or the
    // action moved it out of this one) leaves the selection.
    useEffect(() => {
        setSelectedIds((current) => {
            if (current.size === 0) return current;
            const shown = new Set(tasks.map((task) => task.id));
            const kept = [...current].filter((id) => shown.has(id));
            return kept.length === current.size ? current : new Set(kept);
        });
    }, [tasks]);
    const meId = isGuest() ? GUEST_SEED_ACTOR_ID : user?.id;
    const permissions = savedFilterPermissions(filter, {
        role: access.role,
        userId: meId,
    });
    const [dialog, setDialog] = useState<FilterDialog>();
    const { labels } = useProjectLabels(projectId);
    const labelsById = useMemo(
        () => new Map(labels.map((label) => [label.id, label])),
        [labels]
    );

    const setPeekTarget = useTaskPeekStore((state) => state.setTarget);
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const selectedTaskId = useTasksUiStore((state) => state.selectedTaskId);
    const openedFromList = useRef(false);

    // The panel closed: show what the edits changed (a Task may now fall
    // outside the query). Rows stay as they were while it is open.
    useEffect(() => {
        if (selectedTaskId) return;
        if (!openedFromList.current) return;
        openedFromList.current = false;
        refreshList();
    }, [refreshList, selectedTaskId]);

    const setQuery = useCallback(
        (next: ListQuery, history: "push" | "replace" = "push") => {
            void navigate({
                replace: history === "replace",
                resetScroll: false,
                search: toListPageSearch(next, filter),
                to: ".",
            });
        },
        [filter, navigate]
    );

    const showFilter = (next?: SavedFilter) => {
        void navigate({
            resetScroll: false,
            // Leaving a filter keeps the columns, as Reset does.
            search: next
                ? { filter: next.id }
                : toListSearch({
                      ...DEFAULT_LIST_QUERY,
                      columns: query.columns,
                  }),
            to: ".",
        });
    };

    /** The query as a Saved filter stores it: without what is gone. */
    const storedQuery = () => toStoredListSearch(appliedQuery);

    const saveOverFilter = async () => {
        if (!filter) return;
        try {
            await saved.update.mutateAsync({
                filterId: filter.id,
                patch: { search: storedQuery() },
            });
            void navigate({
                replace: true,
                resetScroll: false,
                search: { filter: filter.id },
                to: ".",
            });
            toast.success(t("list.savedFilters.saved", { name: filter.name }));
        } catch (error) {
            toast.error(savedFilterWriteFailedMessage(t, "save", error));
        }
    };

    const createFilter = async (input: {
        name: string;
        visibility: SavedFilterVisibility;
    }) => {
        const created = await saved.create.mutateAsync({
            ...input,
            search: storedQuery(),
        });
        setDialog(undefined);
        showFilter(created);
        toast.success(t("list.savedFilters.saved", { name: created.name }));
    };

    const editFilter = async (input: {
        name: string;
        visibility: SavedFilterVisibility;
    }) => {
        if (!filter) return;
        await saved.update.mutateAsync({
            filterId: filter.id,
            patch: {
                name: input.name,
                ...(input.visibility === filter.visibility
                    ? {}
                    : { visibility: input.visibility }),
            },
        });
        setDialog(undefined);
    };

    const deleteFilter = async () => {
        if (!filter) return;
        setDeletingId(filter.id);
        try {
            await saved.remove.mutateAsync(filter.id);
            setDialog(undefined);
            // The query stays on screen, now without the filter.
            await navigate({
                replace: true,
                resetScroll: false,
                search: toListSearch(query),
                to: ".",
            });
            toast.success(
                t("list.savedFilters.deleted", { name: filter.name })
            );
        } catch (error) {
            toast.error(savedFilterWriteFailedMessage(t, "delete", error));
        } finally {
            setDeletingId(undefined);
        }
    };

    const onTextChange = useCallback(
        (text: string) => {
            setQuery({ ...query, text }, "replace");
        },
        [query, setQuery]
    );

    const openTask = (task: ListTask) => {
        openedFromList.current = true;
        setPeekTarget({ boardId: task.boardId, projectId });
        // Found by a Comment: the panel scrolls to it and highlights it.
        selectTask(task.id, { focusCommentId: task.commentMatch?.id });
    };

    const sortBy = (column: ListColumn) => {
        const direction =
            query.sort.field === column
                ? query.sort.direction === "asc"
                    ? "desc"
                    : "asc"
                : DESCENDING_FIRST.has(column)
                  ? "desc"
                  : "asc";
        setQuery({ ...query, sort: { direction, field: column } });
    };

    const toggleColumn = (column: ListColumn) => {
        const shown = query.columns.includes(column);
        // A column added goes last: the ones already shown keep their place.
        const columns = shown
            ? query.columns.filter((item) => item !== column)
            : [...query.columns, column];
        setQuery({ ...query, columns });
    };

    // Reset keeps the columns: they are a view choice, not part of the query.
    // With a Saved filter open, Reset goes back to the filter as saved.
    const canReset = filter
        ? view.modified
        : Object.keys(
              toListSearch({ ...query, columns: DEFAULT_LIST_QUERY.columns })
          ).length > 0;
    const reset = () => {
        if (filter) {
            showFilter(filter);
            return;
        }
        setQuery({ ...DEFAULT_LIST_QUERY, columns: query.columns });
    };
    const searchText = query.text.trim();
    // Done columns ticked under «Not Done»: the empty List says why.
    // With an OR, «Not Done» need not hold for every row: no conflict to tell.
    const notDoneConflict = query.where
        ? undefined
        : doneColumnConflict(query.conditions, options.boardColumns);
    const clearText = () => {
        // The text leaves its place in an OR group too.
        setQuery(mapListConditions({ ...query, text: "" }, (item) => item));
    };
    const setComments = (comments: boolean) => {
        setQuery({ ...query, comments });
    };

    // What the viewer's Role lets them change: bulk actions and cells.
    const rolePermissions = {
        canArchive: access.isSettled && access.canDeleteTasks,
        canEdit: access.isSettled && access.canEditTasks,
        canEstimate: access.isSettled && access.canEditEstimate,
        canSprint: access.isSettled && access.canManageBoard,
    };
    const canSelect = Object.values(rolePermissions).some(Boolean);

    const editCell = (task: ListTask, edit: ListCellEdit) => {
        setEdited((current) => ({
            ids: new Set(
                current?.resultsKey === resultsKey ? current.ids : []
            ).add(task.id),
            resultsKey,
        }));
        const after = editedListRow(task, edit, new Date().toISOString());
        setLeftQueryNotice(
            rowMatchesListQuery(after, appliedQuery, today)
                ? ""
                : t("list.cell.leftQuery", { key: task.key })
        );
        void cellEdit.edit(task, edit);
    };
    // The next page starts at the count of rows loaded. A cell edit since
    // they loaded may have moved a row into or out of the pages before it, so
    // the offset no longer holds: every page loads again first, and the rows
    // the edits took out of the query leave then.
    const loadMore = () => {
        if (editedIds.size === 0) {
            void results.fetchNextPage();
            return;
        }
        const refreshed = editedIds;
        void results.refetch().then((next) => {
            // A failed reload keeps the old pages: their offset still fails.
            if (next.isError) return;
            setEdited(
                (current) =>
                    current && {
                        ...current,
                        ids: new Set(
                            [...current.ids].filter((id) => !refreshed.has(id))
                        ),
                    }
            );
            // Past the last page this changes nothing.
            void results.fetchNextPage();
        });
    };
    const selectedTasks = tasks.filter((task) => selectedIds.has(task.id));
    const atLimit = selectedTasks.length >= LIST_BULK_LIMIT;
    // Every row shown is ticked, or as many as one action takes.
    const allShownTicked =
        selectedTasks.length > 0 &&
        (selectedTasks.length === tasks.length || atLimit);

    const toggleSelected = (task: ListTask) => {
        const next = new Set(selectedIds);
        if (next.has(task.id)) next.delete(task.id);
        else if (!atLimit) next.add(task.id);
        setSelectedIds(next);
    };

    // Ticks the rows shown, in order, up to the limit; once that is done,
    // unticks them all.
    const toggleShown = () => {
        if (allShownTicked) {
            setSelectedIds(NOTHING_SELECTED);
            return;
        }
        const next = new Set(selectedIds);
        for (const task of tasks) {
            if (next.size >= LIST_BULK_LIMIT) break;
            next.add(task.id);
        }
        setSelectedIds(next);
    };

    const skippedIds = bulkResult
        ? skippedToSelect(bulkResult, tasks, selectedIds)
        : undefined;

    // Undo returns each Task this edit changed to its own previous value,
    // through the same per-Task writes; it cannot itself be undone.
    const undoBulk = async (reverts: readonly ListBulkRevert[]) => {
        if (bulkBusy.current) return;
        bulkBusy.current = true;
        setBulkRun(undefined);
        const undoing = (done: number) =>
            toast.loading(
                t("list.bulk.undoing", { done, total: reverts.length }),
                { id: UNDO_TOAST_ID }
            );
        toast.dismiss(BULK_TOAST_ID);
        undoing(0);
        try {
            const result = await bulk.undo(reverts, (done) => undoing(done));
            if (result.skipped.length > 0) {
                toast.dismiss(UNDO_TOAST_ID);
                setBulkRun({ result, resultsKey, undo: [], undone: true });
            } else {
                toast.success(
                    t("list.bulk.undone", { count: result.changed.length }),
                    { id: UNDO_TOAST_ID }
                );
            }
        } catch {
            // Nothing was written: the Tasks were not read.
            toast.error(t("list.bulk.undoFailed"), {
                action: {
                    label: t("list.bulk.undo"),
                    onClick: () => void undoBulk(reverts),
                },
                id: UNDO_TOAST_ID,
            });
        } finally {
            bulkBusy.current = false;
        }
    };

    const runBulk = async (action: ListBulkAction) => {
        if (bulkBusy.current) return;
        bulkBusy.current = true;
        setBulkRun(undefined);
        toast.dismiss(BULK_TOAST_ID);
        toast.dismiss(UNDO_TOAST_ID);
        try {
            const { undo, ...result } = await bulk.run(action, selectedTasks, {
                columnsByBoardId: options.columnsByBoardId,
                sprintBoardIds: new Map(
                    options.sprints.map((sprint) => [sprint.id, sprint.boardId])
                ),
            });
            if (result.skipped.length > 0) {
                setBulkRun({ result, resultsKey, undo, undone: false });
            } else if (result.changed.length === 0) {
                toast.info(t("list.bulk.nothingToChange"), {
                    id: BULK_TOAST_ID,
                });
            } else {
                toast.success(
                    result.unchanged.length > 0
                        ? t("list.bulk.changedSomeUnchanged", {
                              count: result.changed.length,
                              unchanged: result.unchanged.length,
                          })
                        : t("list.bulk.changed", {
                              count: result.changed.length,
                          }),
                    {
                        action:
                            undo.length > 0
                                ? {
                                      label: t("list.bulk.undo"),
                                      onClick: () => void undoBulk(undo),
                                  }
                                : undefined,
                        id: BULK_TOAST_ID,
                    }
                );
            }
        } catch {
            toast.error(t("list.bulk.failed"), { id: BULK_TOAST_ID });
        } finally {
            bulkBusy.current = false;
        }
    };

    if (access.isSettled && (access.isError || !access.canView)) {
        return (
            <div className="px-4 py-8">
                <Alert variant="destructive">
                    <AlertDescription>
                        {t("list.projectLoadFailed")}
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    const total = results.data?.pages[0]?.total ?? 0;
    const filterFailed = openFilter.kind === "failed";
    const firstLoad =
        results.data === undefined && !results.isError && !filterFailed;
    const updating = results.isPlaceholderData && results.isFetching;

    return (
        <div className="flex min-w-0 flex-col gap-6 px-4 py-8">
            <div className="flex min-w-0 flex-col gap-1">
                <h1 className="truncate">{t("list.title")}</h1>
                <p className="text-body text-muted-foreground">
                    {project?.name ? `${project.name} · ` : ""}
                    {t("list.subtitle")}
                </p>
            </div>

            <div className="flex flex-col gap-3">
                <SavedFilterBar
                    current={filter}
                    filters={saved.filters}
                    held={filterHeld}
                    load={filtersView.kind}
                    modified={view.modified}
                    onDelete={() => setDialog("delete")}
                    onEdit={() => setDialog("edit")}
                    onOpen={showFilter}
                    onRetry={() => {
                        void saved.refetch();
                    }}
                    onSave={() => {
                        void saveOverFilter();
                    }}
                    onSaveAs={() => setDialog("create")}
                    permissions={permissions}
                    saving={saved.update.isPending}
                />
                {openFilter.kind === "missing" ? (
                    <Alert>
                        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                            {t("list.savedFilters.notFound")}
                            <Button
                                className="text-foreground"
                                onClick={() => showFilter()}
                                size="sm"
                                type="button"
                                variant="outline"
                            >
                                {t("list.savedFilters.openWithout")}
                            </Button>
                        </AlertDescription>
                    </Alert>
                ) : undefined}
                {filter && hasRemoved ? (
                    <Alert>
                        <AlertTitle>
                            {t("list.removed.warningTitle")}
                        </AlertTitle>
                        <AlertDescription className="flex flex-col items-start gap-2">
                            {t("list.removed.warning")}
                            {permissions.canEdit ? (
                                <Button
                                    className="text-foreground"
                                    disabled={saved.update.isPending}
                                    onClick={() => {
                                        void saveOverFilter();
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    {t("list.removed.saveWithout")}
                                </Button>
                            ) : undefined}
                        </AlertDescription>
                    </Alert>
                ) : undefined}
            </div>

            {filterHeld ? (
                <ListQueryBarSkeleton />
            ) : (
                <ListQueryBar
                    canReset={canReset}
                    meId={meId}
                    onCommentsChange={setComments}
                    onConditionsChange={(
                        conditions: ListCondition[],
                        history
                    ) => {
                        setQuery({ ...query, conditions }, history);
                    }}
                    onJqlSearch={(next) => {
                        setQuery({ ...query, ...next, where: next.where });
                    }}
                    onReset={reset}
                    onTextChange={onTextChange}
                    options={options}
                    query={query}
                    removed={removed}
                    runs={appliedQuery}
                />
            )}

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                        <p
                            aria-live="polite"
                            className="font-mono text-meta text-muted-foreground tabular-nums"
                        >
                            {firstLoad
                                ? t("list.loading")
                                : updating
                                  ? t("list.updating")
                                  : results.data
                                    ? t("list.count", { count: total })
                                    : ""}
                        </p>
                        {/* No header shows the sort when its column is hidden. */}
                        {query.columns.includes(
                            query.sort.field
                        ) ? undefined : (
                            <p className="text-meta text-muted-foreground">
                                {t(`list.sortedBy.${query.sort.direction}`, {
                                    column: t(
                                        `list.columns.${query.sort.field}`
                                    ),
                                })}
                            </p>
                        )}
                    </div>
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            disabled={filterHeld}
                            render={
                                <Button
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                />
                            }
                        >
                            <Columns3 data-icon="inline-start" />
                            {t("list.columnsMenu")}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            className="w-auto min-w-44"
                        >
                            {LIST_COLUMNS.map((column) => (
                                <DropdownMenuCheckboxItem
                                    checked={query.columns.includes(column)}
                                    disabled={LIST_FIXED_COLUMNS.includes(
                                        column
                                    )}
                                    key={column}
                                    onCheckedChange={() => toggleColumn(column)}
                                >
                                    {t(`list.columns.${column}`)}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                {filterFailed ? (
                    <ListLoadFailed
                        onRetry={() => {
                            void saved.refetch();
                        }}
                        retrying={saved.isFetching}
                    />
                ) : results.isError && !results.data ? (
                    <ListLoadFailed
                        onRetry={() => {
                            void results.refetch();
                        }}
                        retrying={results.isFetching}
                    />
                ) : firstLoad ? (
                    <ListSkeleton />
                ) : tasks.length === 0 ? (
                    <Empty className="border border-dashed">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <SearchX />
                            </EmptyMedia>
                            <EmptyTitle>
                                {searchText
                                    ? t("list.empty.textTitle", {
                                          text: searchText,
                                      })
                                    : t("list.empty.title")}
                            </EmptyTitle>
                            <EmptyDescription>
                                {notDoneConflict === undefined
                                    ? searchText
                                        ? t("list.empty.textDescription")
                                        : t("list.empty.description")
                                    : t("list.empty.doneColumns")}
                            </EmptyDescription>
                        </EmptyHeader>
                        {searchText ||
                        canReset ||
                        notDoneConflict !== undefined ? (
                            <EmptyContent className="flex-row flex-wrap justify-center">
                                {notDoneConflict === undefined ? undefined : (
                                    <Button
                                        onClick={() => {
                                            setQuery({
                                                ...query,
                                                conditions:
                                                    query.conditions.filter(
                                                        (_, index) =>
                                                            index !==
                                                            notDoneConflict
                                                    ),
                                            });
                                        }}
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("list.removeCondition", {
                                            name: t("list.chips.notDone"),
                                        })}
                                    </Button>
                                )}
                                {searchText && !query.comments ? (
                                    <Button
                                        onClick={() => setComments(true)}
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("list.searchComments")}
                                    </Button>
                                ) : undefined}
                                {searchText ? (
                                    <Button
                                        onClick={clearText}
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("list.clearText")}
                                    </Button>
                                ) : undefined}
                                {canReset ? (
                                    <Button
                                        onClick={reset}
                                        type="button"
                                        variant="outline"
                                    >
                                        {t("list.reset")}
                                    </Button>
                                ) : undefined}
                            </EmptyContent>
                        ) : undefined}
                    </Empty>
                ) : (
                    <div
                        className={
                            updating
                                ? "opacity-60 transition-opacity"
                                : "transition-opacity"
                        }
                    >
                        <ListTable
                            cellEdit={
                                rolePermissions.canEdit ||
                                rolePermissions.canEstimate
                                    ? {
                                          choices: {
                                              columnsByBoardId:
                                                  options.columnsByBoardId,
                                              labels,
                                              load: options.load,
                                              onRetry: options.retry,
                                              people,
                                          },
                                          editable: (column, task) =>
                                              listCellEditable(
                                                  column,
                                                  task,
                                                  rolePermissions
                                              ),
                                          isSaving: cellEdit.isSaving,
                                          onEdit: editCell,
                                      }
                                    : undefined
                            }
                            columns={query.columns}
                            labelsById={labelsById}
                            noLongerMatchingIds={noLongerMatchingIds}
                            onOpenTask={openTask}
                            onSort={sortBy}
                            openTaskId={selectedTaskId}
                            searchText={searchText}
                            selection={
                                canSelect
                                    ? {
                                          allTicked: allShownTicked,
                                          atLimit,
                                          disabled: bulk.progress !== undefined,
                                          limit: LIST_BULK_LIMIT,
                                          onToggle: toggleSelected,
                                          onToggleShown: toggleShown,
                                          selectedIds,
                                      }
                                    : undefined
                            }
                            sort={query.sort}
                            tasks={tasks}
                        />
                    </div>
                )}

                {bulkResult || selectedTasks.length > 0 ? (
                    // Over the rows while they scroll, below them at the end.
                    <div className="sticky bottom-3 z-20 flex flex-col gap-2">
                        {bulkResult ? (
                            <ListBulkResultAlert
                                onHide={() => setBulkRun(undefined)}
                                onOpenTask={openTask}
                                onSelectSkipped={
                                    skippedIds
                                        ? () => {
                                              setSelectedIds(
                                                  new Set(skippedIds)
                                              );
                                          }
                                        : undefined
                                }
                                onUndo={
                                    shownUndo.length > 0
                                        ? () => void undoBulk(shownUndo)
                                        : undefined
                                }
                                result={bulkResult}
                                undone={shownRun?.undone}
                            />
                        ) : undefined}
                        {selectedTasks.length > 0 ? (
                            <ListBulkBar
                                atLimit={atLimit}
                                onClear={() => setSelectedIds(NOTHING_SELECTED)}
                                onRun={runBulk}
                                options={options}
                                permissions={rolePermissions}
                                progress={bulk.progress}
                                selected={selectedTasks}
                            />
                        ) : undefined}
                    </div>
                ) : undefined}

                <p aria-live="polite" className="sr-only">
                    {leftQueryNotice}
                </p>

                {tasks.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-meta text-muted-foreground tabular-nums">
                            {t("list.shown", {
                                shown: tasks.length,
                                total,
                            })}
                        </p>
                        {results.hasNextPage ? (
                            <Button
                                disabled={results.isFetching}
                                onClick={loadMore}
                                type="button"
                                variant="outline"
                            >
                                {t("list.loadMore")}
                            </Button>
                        ) : undefined}
                    </div>
                ) : undefined}
                {results.isError && results.data ? (
                    <ListLoadFailed
                        onRetry={() => {
                            void results.refetch();
                        }}
                        retrying={results.isFetching}
                    />
                ) : undefined}
            </div>

            {dialog === "create" || (dialog === "edit" && filter) ? (
                <SavedFilterDialog
                    canChangeVisibility={
                        dialog === "create" || permissions.canChangeVisibility
                    }
                    canShare={permissions.canShare}
                    filter={dialog === "edit" ? filter : undefined}
                    onClose={() => setDialog(undefined)}
                    onSubmit={dialog === "edit" ? editFilter : createFilter}
                />
            ) : undefined}
            {filter ? (
                <ConfirmDialog
                    cancelLabel={t("list.savedFilters.dialog.cancel")}
                    confirmLabel={t("list.savedFilters.deleteConfirm")}
                    description={
                        filter.visibility === "team"
                            ? t("list.savedFilters.deleteTeamDescription")
                            : t("list.savedFilters.deletePersonalDescription")
                    }
                    onCancel={() => setDialog(undefined)}
                    onConfirm={() => {
                        void deleteFilter();
                    }}
                    open={dialog === "delete"}
                    pending={deletingId !== undefined}
                    title={t("list.savedFilters.deleteTitle", {
                        name: filter.name,
                    })}
                />
            ) : undefined}
        </div>
    );
}

function ListLoadFailed({
    onRetry,
    retrying,
}: {
    onRetry: () => void;
    retrying: boolean;
}) {
    const { t } = useTranslation("board");
    return (
        <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                {t("list.loadFailed")}
                <Button
                    disabled={retrying}
                    onClick={onRetry}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {t("list.retry")}
                </Button>
            </AlertDescription>
        </Alert>
    );
}

/** The query bar's place while the filter the URL names loads. */
function ListQueryBarSkeleton() {
    return (
        <div aria-hidden className="flex flex-col gap-3">
            <Skeleton height={32} />
            {/* The pinned pickers' row. */}
            <div className="max-w-md">
                <Skeleton height={28} />
            </div>
            <div className="flex flex-wrap gap-2">
                <Skeleton height={28} width={160} />
                <Skeleton height={28} width={120} />
            </div>
        </div>
    );
}

function ListSkeleton() {
    return (
        <div
            aria-hidden
            className="flex flex-col border-x border-t border-border bg-card"
        >
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <div
                    className="flex items-center gap-3 border-b border-border px-3 py-2.5"
                    key={index}
                >
                    <Skeleton width={72} />
                    <div className="min-w-0 flex-1">
                        <Skeleton />
                    </div>
                    <div className="hidden sm:block">
                        <Skeleton width={96} />
                    </div>
                    <Skeleton width={56} />
                </div>
            ))}
        </div>
    );
}
