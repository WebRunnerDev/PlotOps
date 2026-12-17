/**
 * The Realtime channel of a Project's Tasks, one per Project for the whole
 * tab, and the one refresh path local writes share with it. Mounted through
 * `useTasksRealtime`; a write asks for its refresh here, whether or not a
 * channel is live.
 */
import type {
    RealtimeChannel,
    RealtimePostgresChangesPayload,
} from "@supabase/supabase-js";
import type { QueryClient } from "@tanstack/react-query";

import { taskMoveMutationKey } from "@/entities/task";
import { fetchChangedTasks } from "@/features/tasks/api/tasks-api";
import { invalidateTasksSlice } from "@/features/tasks/model/board-query-cache";
import {
    applyTaskRealtimeChanges,
    type TaskRealtimeChange,
    taskRealtimeChange,
} from "@/features/tasks/model/tasks-realtime-changes";
import {
    createTasksRealtimeInvalidationController,
    type TasksRealtimeInvalidationController,
} from "@/features/tasks/model/tasks-realtime-invalidation";
import { catchUpAfterReconnect } from "@/shared/api/realtime-catch-up";
import { supabase } from "@/shared/api/supabase";

/** Ref-count Realtime channels so multiple mounts share one `tasks` subscription. */
const taskChannels = new Map<
    string,
    { channel: RealtimeChannel; subscribers: number }
>();

/** One coalescing invalidation controller per Project (shared with the channel). */
const taskInvalidationControllers = new Map<
    string,
    TasksRealtimeInvalidationController<TaskRealtimeChange>
>();

/**
 * Hold the Project's refreshes while a drag is under way; returns the
 * release. Nothing to hold without a live channel (Guest).
 */
export function holdTasksRefreshForDrag(projectId: string): () => void {
    return (
        taskInvalidationControllers.get(projectId)?.holdForDrag() ?? (() => {})
    );
}

/** Whether the Project's Realtime channel is live: never in Guest Mode. */
export function isTasksRealtimeLive(projectId: string): boolean {
    return taskInvalidationControllers.has(projectId);
}

/**
 * Refresh the Tasks slice after a move settled. With Realtime live, coalesced
 * with its echo so the drop animation is not followed by a second sortable
 * layout pass; Guest (no Realtime) refetches at once.
 */
export function refreshTasksAfterMove(
    queryClient: QueryClient,
    projectId: string
) {
    const controller = taskInvalidationControllers.get(projectId);
    if (controller) {
        controller.onMoveSettled();
        return;
    }
    requestTasksRefresh(queryClient, projectId);
}

/**
 * Refresh the Tasks slice after a local write. Goes through the Project's
 * Realtime controller when one is live, so the write and its Realtime echo
 * cost one board refetch; Guest (no Realtime) refetches at once.
 */
export function requestTasksRefresh(
    queryClient: QueryClient,
    projectId: string
) {
    const controller = taskInvalidationControllers.get(projectId);
    if (controller) {
        controller.requestInvalidation();
        return;
    }
    void invalidateTasksSlice(queryClient, projectId);
}

/** Join the Project's channel, opening it for the first; returns the leave. */
export function subscribeTasksChannel(
    projectId: string,
    queryClient: QueryClient
): () => void {
    const existing = taskChannels.get(projectId);
    if (existing) {
        existing.subscribers += 1;
        return () => releaseTasksChannel(projectId);
    }

    const controller = ensureTasksInvalidationController(
        projectId,
        queryClient
    );

    const channel = supabase
        // Unique topic: `supabase.channel(name)` reuses an existing channel, and
        // `.on()` after `subscribe()` throws. Ref-counting + a fresh name avoids both.
        .channel(`tasks:${projectId}:${crypto.randomUUID()}`)
        .on(
            "postgres_changes",
            {
                event: "*",
                filter: `project_id=eq.${projectId}`,
                schema: "public",
                table: "tasks",
            },
            (payload) => {
                requestRealtimeChange(controller, "tasks", payload);
            }
        )
        .on(
            "postgres_changes",
            {
                event: "*",
                filter: `project_id=eq.${projectId}`,
                schema: "public",
                table: "task_git_links",
            },
            (payload) => {
                requestRealtimeChange(controller, "task_git_links", payload);
            }
        )
        // Changes missed while the channel was down have no rows to patch
        // by: refetch the Project's Boards, as a keyless DELETE does.
        .subscribe(
            catchUpAfterReconnect(() => {
                controller.requestInvalidation();
            })
        );

    taskChannels.set(projectId, { channel, subscribers: 1 });
    return () => releaseTasksChannel(projectId);
}

function ensureTasksInvalidationController(
    projectId: string,
    queryClient: QueryClient
): TasksRealtimeInvalidationController<TaskRealtimeChange> {
    const existing = taskInvalidationControllers.get(projectId);
    if (existing) return existing;

    const controller =
        createTasksRealtimeInvalidationController<TaskRealtimeChange>({
            applyChanges: (changes, signal) =>
                applyTaskRealtimeChanges(queryClient, projectId, changes, {
                    fetchChangedTasks,
                    signal,
                }),
            invalidate: () => invalidateTasksSlice(queryClient, projectId),
            pendingMoveCount: () =>
                queryClient.isMutating({
                    mutationKey: taskMoveMutationKey(projectId),
                }),
        });
    taskInvalidationControllers.set(projectId, controller);
    return controller;
}

function releaseTasksChannel(projectId: string) {
    const entry = taskChannels.get(projectId);
    if (!entry) return;

    entry.subscribers -= 1;
    if (entry.subscribers > 0) return;

    taskChannels.delete(projectId);
    void supabase.removeChannel(entry.channel);

    const controller = taskInvalidationControllers.get(projectId);
    if (controller) {
        controller.dispose();
        taskInvalidationControllers.delete(projectId);
    }
}

/**
 * Hand one Realtime event to the controller as the row it changed (#427), so
 * it patches that row instead of refetching the Project's Boards.
 */
function requestRealtimeChange(
    controller: TasksRealtimeInvalidationController<TaskRealtimeChange>,
    table: "task_git_links" | "tasks",
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>
) {
    const change = taskRealtimeChange(table, payload);
    if (change) {
        controller.requestChanges([change]);
        return;
    }
    // A DELETE without its key: nothing to patch by, so refetch it all.
    controller.requestInvalidation();
}
