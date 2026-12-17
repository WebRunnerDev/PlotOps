import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import type { ListTask } from "@/features/list";

import { taskKeys } from "@/entities/task";
import { isGuest } from "@/features/guest-mode";
import { notificationsKeys } from "@/features/notifications";
import {
    planSprintMembershipMove,
    resolveSprintsProvider,
    sprintKeys,
} from "@/features/sprints";
import { resolveTasksProvider } from "@/features/tasks";
import {
    type ListBulkAction,
    type ListBulkChange,
    ListBulkChangedSinceError,
    type ListBulkContext,
    type ListBulkResult,
    planListBulkAction,
    runListBulkAction,
} from "@/widgets/list-page/lib/list-bulk-action";
import {
    listBulkRevert,
    type ListBulkRevert,
    planListBulkUndo,
} from "@/widgets/list-page/lib/list-bulk-undo";

/** How far a running bulk action, or its undo, has got. */
export type ListBulkProgress = {
    finished: number;
    total: number;
    undoing: boolean;
};

/** What a bulk action did, and how to undo the Tasks it changed. */
export type ListBulkRun = ListBulkResult & {
    /** Last changed first; empty after an archive. */
    undo: ListBulkRevert[];
};

/**
 * Run a bulk action over the selected List rows: each Task gets the request
 * a single edit in the Task panel sends, so the database writes its Activity
 * and Notifications as for that edit (ADR 0039). A Sprint takes the Tasks at
 * its end, as the Backlog's move does, planned from where the Tasks are now,
 * not where the List read them. A Label write sends the Task's whole list:
 * it is read just before that Task's own write, so a Label added meanwhile
 * stays. A write that finds the value already set counts as unchanged. Each
 * Task written keeps its values from right before its write, for the undo.
 */
export async function applyListBulkAction({
    action,
    context,
    guest,
    onProgress,
    projectId,
    tasks,
}: {
    action: ListBulkAction;
    context: ListBulkContext;
    guest: boolean;
    onProgress?: (finished: number, total: number) => void;
    projectId: string;
    tasks: readonly ListTask[];
}): Promise<ListBulkRun> {
    const projectTasks =
        action.kind === "sprint"
            ? await resolveTasksProvider(guest).fetchProjectTasks(projectId)
            : [];
    const freshById = new Map(projectTasks.map((task) => [task.id, task]));
    const rows = tasks.map((row) => {
        const fresh = freshById.get(row.id);
        return fresh ? { ...row, sprintId: fresh.sprintId } : row;
    });
    const steps = planListBulkAction(action, rows, context);
    const sprintPositions = new Map<string, number>();
    if (action.kind === "sprint") {
        for (const update of planSprintMembershipMove({
            targetSprintId: action.sprintId,
            taskIds: steps.flatMap((step) =>
                step.kind === "change" ? [step.task.id] : []
            ),
            tasks: projectTasks,
        })) {
            if (update.sprintPosition !== null) {
                sprintPositions.set(update.taskId, update.sprintPosition);
            }
        }
    }

    const write = taskWriter(guest);
    const reverts = new Map<string, ListBulkRevert>();
    const result = await runListBulkAction(
        steps,
        async (task, change) => {
            const done = await write(task, change, {
                labels: "skipWhenSet",
                sprintPosition: sprintPositions.get(task.id),
            });
            const revert = done
                ? listBulkRevert(task, change, {
                      ...task,
                      sprintPosition: freshById.get(task.id)?.sprintPosition,
                  })
                : undefined;
            if (revert) reverts.set(task.id, revert);
            return done;
        },
        onProgress
    );
    return {
        ...result,
        undo: result.changed
            .toReversed()
            .flatMap((task) => reverts.get(task.id) ?? []),
    };
}

/**
 * Undo a bulk edit: put back each Task it changed, in the order given,
 * through the same write as the edit, read from the Tasks as they are now. A
 * Task changed by someone since (its Labels read just before its write) or
 * archived since is listed and left as it is.
 */
export async function undoListBulkAction({
    guest,
    onProgress,
    projectId,
    reverts,
}: {
    guest: boolean;
    onProgress?: (finished: number, total: number) => void;
    projectId: string;
    reverts: readonly ListBulkRevert[];
}): Promise<ListBulkResult> {
    const now = await resolveTasksProvider(guest).fetchProjectTasks(projectId);
    const steps = planListBulkUndo(
        reverts,
        new Map(now.map((task) => [task.id, task]))
    );
    const positions = new Map(
        reverts.map((revert) => [revert.task.id, revert.sprintPosition])
    );
    const write = taskWriter(guest);
    return runListBulkAction(
        steps,
        (task, change) =>
            write(task, change, {
                labels: "changedSinceWhenSet",
                sprintPosition: positions.get(task.id),
            }),
        onProgress
    );
}

/**
 * The List's bulk actions: `run` applies one to the selected rows, `undo`
 * puts back what a field edit changed; each refreshes what it may have
 * changed (the List, Boards, Activity, Sprints, Watchers). `progress` is set
 * while either runs, and `onProgress` hears it too.
 */
export function useListBulkActions(projectId: string) {
    const queryClient = useQueryClient();
    const [progress, setProgress] = useState<ListBulkProgress>();

    const track = useCallback(
        async <T>(
            /** What the run writes: it picks the queries to refresh. */
            kind: ListBulkAction["kind"] | ListBulkChange["kind"] | undefined,
            undoing: boolean,
            total: number,
            work: (
                onProgress: (finished: number, total: number) => void
            ) => Promise<T>,
            onProgress?: (finished: number, total: number) => void
        ) => {
            setProgress({ finished: 0, total, undoing });
            try {
                return await work((finished, all) => {
                    setProgress({ finished, total: all, undoing });
                    onProgress?.(finished, all);
                });
            } finally {
                setProgress(undefined);
                void queryClient.invalidateQueries({ queryKey: taskKeys.all });
                if (kind === "sprint" || kind === "archive") {
                    void queryClient.invalidateQueries({
                        queryKey: sprintKeys.all,
                    });
                }
                if (kind === "assignee") {
                    // A new Assignee is enrolled as a Watcher.
                    void queryClient.invalidateQueries({
                        queryKey: notificationsKeys.all,
                    });
                }
            }
        },
        [queryClient]
    );

    const run = useCallback(
        (
            action: ListBulkAction,
            tasks: readonly ListTask[],
            context: ListBulkContext
        ) =>
            track(action.kind, false, tasks.length, (onProgress) =>
                applyListBulkAction({
                    action,
                    context,
                    guest: isGuest(),
                    onProgress,
                    projectId,
                    tasks,
                })
            ),
        [projectId, track]
    );

    const undo = useCallback(
        (
            reverts: readonly ListBulkRevert[],
            onProgress?: (finished: number, total: number) => void
        ) =>
            track(
                reverts[0]?.set.kind,
                true,
                reverts.length,
                (report) =>
                    undoListBulkAction({
                        guest: isGuest(),
                        onProgress: report,
                        projectId,
                        reverts,
                    }),
                onProgress
            ),
        [projectId, track]
    );

    return { progress, run, undo };
}

/**
 * One Task's write, as the Task panel sends it; `false` when a Label write
 * found the Label as wanted and sent nothing. An undo instead throws
 * {@link ListBulkChangedSinceError} then: someone changed the Labels since.
 */
function taskWriter(guest: boolean) {
    const tasksProvider = resolveTasksProvider(guest);
    const sprintsProvider = resolveSprintsProvider(guest);

    const writeLabels = async (
        taskId: string,
        labels: "changedSinceWhenSet" | "skipWhenSet",
        next: (labelIds: string[]) => string[]
    ) => {
        const labelIds = await tasksProvider.fetchTaskLabelIds(taskId);
        const nextIds = next(labelIds);
        if (nextIds.length === labelIds.length) {
            if (labels === "changedSinceWhenSet") {
                throw new ListBulkChangedSinceError();
            }
            return false;
        }
        await tasksProvider.updateTaskDetails(taskId, {}, nextIds);
        return true;
    };

    return async (
        task: ListTask,
        change: ListBulkChange,
        {
            labels,
            sprintPosition,
        }: {
            labels: "changedSinceWhenSet" | "skipWhenSet";
            /** The Task's place in the Sprint or the Backlog it goes to. */
            sprintPosition?: number;
        }
    ) => {
        switch (change.kind) {
            case "addLabel": {
                return writeLabels(task.id, labels, (labelIds) =>
                    labelIds.includes(change.labelId)
                        ? labelIds
                        : [...labelIds, change.labelId]
                );
            }
            case "archive": {
                const { archivedCount } =
                    await tasksProvider.archiveTaskRecords([task.id]);
                return archivedCount > 0;
            }
            case "assignee": {
                await tasksProvider.updateTaskDetails(task.id, {
                    assignee_id: change.assigneeId,
                });
                return true;
            }
            case "estimate": {
                await tasksProvider.updateTaskDetails(task.id, {
                    estimate: change.estimate,
                });
                return true;
            }
            case "priority": {
                await tasksProvider.updateTaskDetails(task.id, {
                    priority: change.priority,
                });
                return true;
            }
            case "removeLabel": {
                return writeLabels(task.id, labels, (labelIds) =>
                    labelIds.filter((id) => id !== change.labelId)
                );
            }
            case "sprint": {
                await sprintsProvider.assignTasksToSprint([
                    {
                        sprintId: change.sprintId,
                        sprintPosition: sprintPosition ?? null,
                        taskId: task.id,
                    },
                ]);
                return true;
            }
            case "status": {
                await tasksProvider.updateTaskRecord(task.id, {
                    status: change.status,
                });
                return true;
            }
        }
    };
}
