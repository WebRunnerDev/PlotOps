import { useNavigate } from "@tanstack/react-router";
import { Columns3, SearchX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";

import { useTaskPeekStore, useTasksUiStore } from "@/entities/task";
import { useProjectLabels } from "@/features/labels";
import {
    DEFAULT_LIST_QUERY,
    LIST_COLUMNS,
    LIST_FIXED_COLUMNS,
    type ListColumn,
    type ListCondition,
    type ListQuery,
    type ListSearch,
    type ListTask,
    parseListSearch,
    toListSearch,
    useListTasks,
    useRefreshList,
} from "@/features/list";
import { useProject, useProjectAccess } from "@/features/projects";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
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
import { useListOptions } from "@/widgets/list-page/model/use-list-options";

import { ListQueryBar } from "./list-query-bar";
import { ListTable } from "./list-table";

type ListPageProperties = {
    projectId: string;
    /** The route's search params: the whole List query. */
    search: ListSearch;
};

const NO_TASKS: ListTask[] = [];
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
 * held in the URL. A row opens the Task in the panel; the results stay put.
 */
export function ListPage({ projectId, search }: ListPageProperties) {
    const { t } = useTranslation("board");
    const navigate = useNavigate();
    const query = useMemo(() => parseListSearch(search), [search]);
    const { data: project } = useProject(projectId);
    const access = useProjectAccess(projectId);
    const canRead = access.isSettled && !access.isError && access.canView;
    const results = useListTasks(projectId, query, canRead);
    const refreshList = useRefreshList(projectId);
    const options = useListOptions(projectId);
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
                search: toListSearch(next),
                to: ".",
            });
        },
        [navigate]
    );

    const onTextChange = useCallback(
        (text: string) => {
            setQuery({ ...query, text }, "replace");
        },
        [query, setQuery]
    );

    const openTask = (task: ListTask) => {
        openedFromList.current = true;
        setPeekTarget({ boardId: task.boardId, projectId });
        selectTask(task.id);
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
    const canReset =
        Object.keys(
            toListSearch({ ...query, columns: DEFAULT_LIST_QUERY.columns })
        ).length > 0;
    const reset = () => {
        setQuery({ ...DEFAULT_LIST_QUERY, columns: query.columns });
    };
    const searchText = query.text.trim();
    const clearText = () => {
        setQuery({ ...query, text: "" });
    };
    const setComments = (comments: boolean) => {
        setQuery({ ...query, comments });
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

    const tasks = results.data?.pages.flatMap((page) => page.tasks) ?? NO_TASKS;
    const total = results.data?.pages[0]?.total ?? 0;
    const firstLoad = results.data === undefined && !results.isError;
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

            <ListQueryBar
                canReset={canReset}
                onCommentsChange={setComments}
                onConditionsChange={(conditions: ListCondition[], history) => {
                    setQuery({ ...query, conditions }, history);
                }}
                onReset={reset}
                onTextChange={onTextChange}
                options={options}
                query={query}
            />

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

                {results.isError && !results.data ? (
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
                                {searchText
                                    ? t("list.empty.textDescription")
                                    : t("list.empty.description")}
                            </EmptyDescription>
                        </EmptyHeader>
                        {searchText || canReset ? (
                            <EmptyContent className="flex-row flex-wrap justify-center">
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
                            columns={query.columns}
                            labelsById={labelsById}
                            onOpenTask={openTask}
                            onSort={sortBy}
                            openTaskId={selectedTaskId}
                            searchText={searchText}
                            sort={query.sort}
                            tasks={tasks}
                        />
                    </div>
                )}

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
                                disabled={results.isFetchingNextPage}
                                onClick={() => {
                                    void results.fetchNextPage();
                                }}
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
