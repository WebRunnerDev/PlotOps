import { X } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useProjectLabels } from "@/features/labels";
import { useProjectPeople } from "@/features/projects";
import { useBacklogFilters } from "@/features/sprints/model/use-backlog-filters";
import {
    useBoardCompletedVisibilityStore,
    useBoardSortStore,
    useProjectEpics,
} from "@/features/tasks";
import { BoardTaskToolbar } from "@/features/tasks/ui";

type BacklogFilterBarProperties = {
    backlogFilters: ReturnType<typeof useBacklogFilters>;
    boardId: string;
    projectId: string;
};

/** The Board's toolbar over the Backlog, and the "unestimated only" chip. */
export function BacklogFilterBar({
    backlogFilters,
    boardId,
    projectId,
}: BacklogFilterBarProperties) {
    const { t } = useTranslation("board");
    const {
        boardSort,
        filters,
        hideCompleted,
        onlyUnestimated,
        searchQuery,
        setFilters,
        setOnlyUnestimated,
        setSearchQuery,
    } = backlogFilters;
    const { labels } = useProjectLabels(projectId);
    const people = useProjectPeople(projectId);
    const { epics } = useProjectEpics(projectId);
    const epicFilterOptions = useMemo(
        () =>
            epics
                .filter((epic) => epic.archivedAt === undefined)
                .map((epic) => ({
                    color: epic.color,
                    id: epic.id,
                    key: epic.key,
                    title: epic.title,
                })),
        [epics]
    );
    const setBoardSort = useBoardSortStore((state) => state.setBoardSort);
    const setHideCompleted = useBoardCompletedVisibilityStore(
        (state) => state.setHideCompleted
    );
    const projectLabels = useMemo(
        () => labels.filter((label) => label.projectId === projectId),
        [labels, projectId]
    );

    return (
        <div
            className="flex min-w-0 flex-col gap-2 motion-reveal"
            style={{ animationDelay: "120ms" }}
        >
            <BoardTaskToolbar
                epics={epicFilterOptions}
                filters={filters}
                hideCompleted={hideCompleted}
                labels={projectLabels}
                onChange={setFilters}
                onHideCompletedChange={(next) => {
                    setHideCompleted(boardId, next);
                }}
                onSearchQueryChange={setSearchQuery}
                onSortChange={(sort) => {
                    setBoardSort(boardId, sort);
                }}
                people={people}
                searchQuery={searchQuery}
                sort={boardSort}
            />
            {onlyUnestimated ? (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-2 border border-primary/40 bg-primary/10 px-2 py-1 text-sm">
                        {t("sprints.filterUnestimatedActive")}
                        <button
                            aria-label={t("sprints.filterUnestimatedClear")}
                            className="text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            onClick={() => setOnlyUnestimated(false)}
                            type="button"
                        >
                            <X className="size-3.5" />
                        </button>
                    </span>
                </div>
            ) : null}
        </div>
    );
}
