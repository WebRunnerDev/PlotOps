/** What the Done, archive and delete rules read from the query caches. */
import type { QueryClient } from "@tanstack/react-query";

import type { Task } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type {
    ParentGateTask,
    TaskLinkEdge,
} from "@/features/tasks/lib/task-structure";

import { taskKeys } from "@/entities/task";
import { boardKeys } from "@/features/boards";
import { getBoardSnapshot } from "@/features/tasks/model/board-query-cache";

/** Every Task the caches hold that a Board's rules may ask about, by id. */
export function collectCachedTasks(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): Map<string, Task> {
    const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
    const projectTasks =
        queryClient.getQueryData<Task[]>(taskKeys.project(projectId, true)) ??
        queryClient.getQueryData<Task[]>(taskKeys.project(projectId, false)) ??
        [];
    const archived =
        queryClient.getQueryData<Task[]>(
            taskKeys.archived(projectId, boardId)
        ) ?? [];

    const byId = new Map<string, Task>();
    for (const task of [
        ...(snapshot?.tasks ?? []),
        ...projectTasks,
        ...archived,
    ]) {
        byId.set(task.id, task);
    }
    return byId;
}

/** What the Parent Task rules (`task-structure`) read of those Tasks. */
export function collectParentGateTasks(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): ParentGateTask[] {
    return [
        ...collectCachedTasks(queryClient, projectId, boardId).values(),
    ].map((task) => ({
        archivedAt: task.archivedAt,
        id: task.id,
        isDone: collectDoneColumnIds(queryClient, projectId, boardId).has(
            task.status
        ),
        parentId: task.parentId,
    }));
}

/** The open `blocks` Task Links those Tasks carry. */
export function collectTaskLinkEdges(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): TaskLinkEdge[] {
    const edges: TaskLinkEdge[] = [];
    const seen = new Set<string>();
    for (const task of collectCachedTasks(
        queryClient,
        projectId,
        boardId
    ).values()) {
        // Lists carry each Task's open blockers, not its Task Links (#426).
        for (const sourceId of task.blockerIds ?? []) {
            const targetId = task.id;
            const key = `${sourceId}:${targetId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            edges.push({ kind: "blocks", sourceId, targetId });
        }
    }
    return edges;
}

function collectDoneColumnIds(
    queryClient: QueryClient,
    projectId: string,
    boardId: string
): Set<string> {
    const snapshot = getBoardSnapshot(queryClient, projectId, boardId);
    const doneIds = new Set<string>();
    for (const column of snapshot?.columns ?? []) {
        if (column.isDone) doneIds.add(column.id);
    }
    for (const [, columns] of queryClient.getQueriesData<BoardColumn[]>({
        queryKey: [...boardKeys.all, "columns", projectId],
    })) {
        for (const column of columns ?? []) {
            if (column.isDone) doneIds.add(column.id);
        }
    }
    return doneIds;
}
