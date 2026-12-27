import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";

import type { ProjectEpic, Task, TaskEstimate } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";

import {
    BACKLOG_LIST_PAGE_SIZE,
    shouldOfferSelectAllMatching,
    windowListItems,
} from "@/features/sprints/model/list-window";
import { useListWindow } from "@/features/sprints/model/use-list-window";
import {
    ListWindowControls,
    SelectAllMatchingBanner,
} from "@/features/sprints/ui/list-window-controls";
import { SprintTaskTable } from "@/features/sprints/ui/sprint-task-table";

type WindowedSprintTaskTableProperties = {
    canManage: boolean;
    columns: ReadonlyArray<{ id: string; isDone: boolean; name: string }>;
    containerId: string;
    draggingTaskIds: string[];
    epicsById?: ReadonlyMap<string, ProjectEpic>;
    labels: ProjectLabel[];
    onEstimateChange?: (taskId: string, estimate: null | TaskEstimate) => void;
    onOpenTask?: (taskId: string) => void;
    onRowSelectionChange: OnChangeFn<RowSelectionState>;
    resetKey: string;
    rowSelection: RowSelectionState;
    tasks: Task[];
};

export function WindowedSprintTaskTable({
    canManage,
    columns,
    containerId,
    draggingTaskIds,
    epicsById,
    labels,
    onEstimateChange,
    onOpenTask,
    onRowSelectionChange,
    resetKey,
    rowSelection,
    tasks,
}: WindowedSprintTaskTableProperties) {
    const { loadMore, showAll, visibleCount } = useListWindow(resetKey);
    const listWindow = windowListItems(tasks, visibleCount);
    const selectedVisibleCount = listWindow.visible.reduce(
        (count, task) => count + (rowSelection[task.id] ? 1 : 0),
        0
    );
    const offerSelectAllMatching = shouldOfferSelectAllMatching({
        selectedVisibleCount,
        totalCount: tasks.length,
        visibleCount: listWindow.visible.length,
    });

    return (
        <>
            <SelectAllMatchingBanner
                onSelectAll={() => {
                    onRowSelectionChange((previous) => {
                        const next = { ...previous };
                        for (const task of tasks) {
                            next[task.id] = true;
                        }
                        return next;
                    });
                    showAll(tasks.length);
                }}
                totalCount={tasks.length}
                visible={offerSelectAllMatching}
            />
            <SprintTaskTable
                canManage={canManage}
                columns={columns}
                containerId={containerId}
                draggingTaskIds={draggingTaskIds}
                epicsById={epicsById}
                labels={labels}
                onEstimateChange={onEstimateChange}
                onOpenTask={onOpenTask}
                onRowSelectionChange={onRowSelectionChange}
                rowSelection={rowSelection}
                tasks={listWindow.visible}
            />
            <ListWindowControls
                hasMore={listWindow.hasMore}
                nextCount={Math.min(
                    BACKLOG_LIST_PAGE_SIZE,
                    listWindow.remaining
                )}
                onLoadMore={() => {
                    loadMore(tasks.length);
                }}
                onShowAll={() => {
                    showAll(tasks.length);
                }}
            />
        </>
    );
}
