import type { QueryClient } from "@tanstack/react-query";

import type { BoardTasksCache } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { ProjectLabel } from "@/features/labels";
import type { ProjectBoard } from "@/features/tasks/api/tasks-api";

import { taskKeys } from "@/entities/task";
import { boardKeys, invalidateBoardColumns } from "@/features/boards";
import { labelKeys } from "@/features/labels";

export type BoardWorkspaceSlice = "columns" | "labels" | "tasks";

export function composeProjectBoard(
    columns: BoardColumn[],
    labels: ProjectLabel[],
    tasksCache: BoardTasksCache
): ProjectBoard {
    return {
        columns,
        labels,
        taskPositions: tasksCache.taskPositions,
        tasks: tasksCache.tasks,
    };
}

export function getBoardSnapshot(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): ProjectBoard | undefined {
    const columns = queryClient.getQueryData<BoardColumn[]>(
        boardKeys.columns(projectId, boardId)
    );
    const labels = queryClient.getQueryData<ProjectLabel[]>(
        labelKeys.project(projectId)
    );
    const tasksCache = queryClient.getQueryData<BoardTasksCache>(
        taskKeys.board(projectId, boardId)
    );

    if (!columns || !labels || !tasksCache) return undefined;
    return composeProjectBoard(columns, labels, tasksCache);
}

/**
 * Mark every "does this Board hold Tasks" answer of a Project stale: a
 * create, move, archive or delete anywhere may change one.
 */
export function invalidateBoardHasTasks(
    queryClient: QueryClient,
    projectId: string
): Promise<void> {
    return queryClient.invalidateQueries({
        queryKey: [...taskKeys.all, "board-has-tasks", projectId],
    });
}

export function invalidateBoardWorkspace(
    queryClient: QueryClient,
    projectId: string
) {
    invalidateBoardWorkspaceSlice(queryClient, projectId, "columns");
    invalidateBoardWorkspaceSlice(queryClient, projectId, "labels");
    invalidateBoardWorkspaceSlice(queryClient, projectId, "tasks");
}

/** Invalidate one workspace slice for a Project (all Boards where keyed by project). */
export function invalidateBoardWorkspaceSlice(
    queryClient: QueryClient,
    projectId: string,
    slice: BoardWorkspaceSlice
) {
    switch (slice) {
        case "columns": {
            invalidateBoardColumns(queryClient, projectId);
            return;
        }
        case "labels": {
            void queryClient.invalidateQueries({
                queryKey: labelKeys.project(projectId),
            });
            return;
        }
        case "tasks": {
            void invalidateTasksSlice(queryClient, projectId);
        }
    }
}

/**
 * Refetch a Project's Board, Project, Epic and drawer details Task queries,
 * and whether each Board holds Tasks. Resolves when the active ones have
 * refetched, so a caller can wait instead of cancelling.
 */
export async function invalidateTasksSlice(
    queryClient: QueryClient,
    projectId: string
): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({
            queryKey: [...taskKeys.all, "board", projectId],
        }),
        invalidateBoardHasTasks(queryClient, projectId),
        queryClient.invalidateQueries({
            queryKey: [...taskKeys.all, "project", projectId],
        }),
        // The open drawer's Description and Task Links (#426): lists no
        // longer carry them, so they refresh here.
        queryClient.invalidateQueries({
            queryKey: [...taskKeys.all, "details", projectId],
        }),
        // Epic progress rolls up Task status / membership / Estimates.
        queryClient.invalidateQueries({
            queryKey: taskKeys.epics(projectId),
        }),
    ]);
}

/** Optimistic update of the Board Tasks cache only (columns/Labels unchanged). */
export function setTasksCache(
    queryClient: QueryClient,
    projectId: string,
    boardId: string,
    updater: (current: BoardTasksCache) => BoardTasksCache
) {
    const current = queryClient.getQueryData<BoardTasksCache>(
        taskKeys.board(projectId, boardId)
    );
    if (!current) return;
    queryClient.setQueryData(
        taskKeys.board(projectId, boardId),
        updater(current)
    );
}
