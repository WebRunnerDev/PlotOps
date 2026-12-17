import { useEffect, useMemo, useState } from "react";

import type { Task } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { BoardTaskFilters } from "@/features/tasks";

import { isTaskEstimate } from "@/entities/task";
import { sortBySprintPosition } from "@/features/sprints/lib/sort-by-sprint-position";
import {
    DEFAULT_BOARD_SORT,
    doneColumnIdSet,
    EMPTY_BOARD_FILTERS,
    filterTasks,
    filterTasksBySearchQuery,
    hideCompletedBoardTasks,
    isBoardFiltersActive,
    sortTasksByBoardSort,
    toggleFilterValue,
    useBoardCompletedVisibilityStore,
    useBoardSortStore,
} from "@/features/tasks";

/**
 * What the Backlog's toolbar shows and which Tasks that leaves. Call it in
 * the page: a load error takes the toolbar off the screen, and the choices
 * have to be there when it comes back.
 */
export function useBacklogFilters({
    boardId,
    columns,
    tasks,
}: {
    boardId: string;
    columns: BoardColumn[];
    tasks: Task[];
}) {
    const boardSort = useBoardSortStore(
        (state) => state.byBoardId[boardId] ?? DEFAULT_BOARD_SORT
    );
    const hideCompleted = useBoardCompletedVisibilityStore(
        (state) => state.hideCompletedByBoardId[boardId] === true
    );
    const [searchQuery, setSearchQuery] = useState("");
    const [filters, setFilters] =
        useState<BoardTaskFilters>(EMPTY_BOARD_FILTERS);
    const [onlyUnestimated, setOnlyUnestimated] = useState(false);

    useEffect(() => {
        setSearchQuery("");
        setFilters(EMPTY_BOARD_FILTERS);
        setOnlyUnestimated(false);
    }, [boardId]);

    const filtersActive =
        isBoardFiltersActive(filters) ||
        searchQuery.trim().length > 0 ||
        hideCompleted ||
        onlyUnestimated;

    const doneColumnIds = useMemo(() => doneColumnIdSet(columns), [columns]);

    const visibleTasks = useMemo(() => {
        const filtered = filterTasks(tasks, filters).filter(
            (task) => !onlyUnestimated || !isTaskEstimate(task.estimate)
        );
        const withoutCompleted = hideCompletedBoardTasks(
            filtered,
            doneColumnIds,
            hideCompleted
        );
        return sortTasksByBoardSort(
            filterTasksBySearchQuery(withoutCompleted, searchQuery),
            boardSort
        );
    }, [
        boardSort,
        doneColumnIds,
        filters,
        hideCompleted,
        onlyUnestimated,
        searchQuery,
        tasks,
    ]);

    const backlogTasks = useMemo(() => {
        const group = visibleTasks.filter((task) => !task.sprintId);
        return boardSort.field === "manual"
            ? sortBySprintPosition(group)
            : group;
    }, [boardSort.field, visibleTasks]);

    const listWindowResetKey = useMemo(
        () =>
            JSON.stringify({
                boardId,
                boardSort,
                filters,
                hideCompleted,
                onlyUnestimated,
                searchQuery,
            }),
        [
            boardId,
            boardSort,
            filters,
            hideCompleted,
            onlyUnestimated,
            searchQuery,
        ]
    );

    const handleToggleEpicFilter = (epicId: string) => {
        setFilters((current) => ({
            ...current,
            epicIds: toggleFilterValue(current.epicIds ?? [], epicId),
        }));
    };

    const handleClearEpicFilter = () => {
        setFilters((current) => ({ ...current, epicIds: [] }));
    };

    const clearFilters = () => {
        setSearchQuery("");
        setFilters(EMPTY_BOARD_FILTERS);
        setOnlyUnestimated(false);
    };

    return {
        backlogTasks,
        boardSort,
        clearFilters,
        filters,
        filtersActive,
        handleClearEpicFilter,
        handleToggleEpicFilter,
        hideCompleted,
        listWindowResetKey,
        onlyUnestimated,
        searchQuery,
        setFilters,
        setOnlyUnestimated,
        setSearchQuery,
        visibleTasks,
    };
}
