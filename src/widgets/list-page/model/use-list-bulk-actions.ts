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
    type ListBulkContext,
    type ListBulkResult,
    planListBulkAction,
    runListBulkAction,
} from "@/widgets/list-page/lib/list-bulk-action";

/** How far a running bulk action has got. */
export type ListBulkProgress = { finished: number; total: number };

/**
 * Run a bulk action over the selected List rows: each Task gets the request
 * a single edit in the Task panel sends, so the database writes its Activity
 * and Notifications as for that edit (ADR 0039). A Sprint takes the Tasks at
 * its end, as the Backlog's move does, planned from where the Tasks are now,
 * not where the List read them. A Label write sends the Task's whole list:
 * it is read just before that Task's own write, so a Label added meanwhile
 * stays. A write that finds the value already set counts as unchanged.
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
}): Promise<ListBulkResult> {
    const tasksProvider = resolveTasksProvider(guest);
    const sprintsProvider = resolveSprintsProvider(guest);
    const projectTasks =
        action.kind === "sprint"
            ? await tasksProvider.fetchProjectTasks(projectId)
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

    const writeLabels = async (
        taskId: string,
        next: (labelIds: string[]) => string[]
    ) => {
        const labelIds = await tasksProvider.fetchTaskLabelIds(taskId);
        const nextIds = next(labelIds);
        if (nextIds.length === labelIds.length) return false;
        await tasksProvider.updateTaskDetails(taskId, {}, nextIds);
        return true;
    };

    const apply = async (task: ListTask, change: ListBulkChange) => {
        switch (change.kind) {
            case "addLabel": {
                return writeLabels(task.id, (labelIds) =>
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
                return writeLabels(task.id, (labelIds) =>
                    labelIds.filter((id) => id !== change.labelId)
                );
            }
            case "sprint": {
                await sprintsProvider.assignTasksToSprint([
                    {
                        sprintId: change.sprintId,
                        sprintPosition: sprintPositions.get(task.id) ?? null,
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

    return runListBulkAction(steps, apply, onProgress);
}

/**
 * The List's bulk actions: `run` applies one to the selected rows and
 * refreshes what it may have changed (the List, Boards, Activity, Sprints,
 * Watchers); `progress` is set while one runs.
 */
export function useListBulkActions(projectId: string) {
    const queryClient = useQueryClient();
    const [progress, setProgress] = useState<ListBulkProgress>();

    const run = useCallback(
        async (
            action: ListBulkAction,
            tasks: readonly ListTask[],
            context: ListBulkContext
        ) => {
            setProgress({ finished: 0, total: tasks.length });
            try {
                return await applyListBulkAction({
                    action,
                    context,
                    guest: isGuest(),
                    onProgress: (finished, total) => {
                        setProgress({ finished, total });
                    },
                    projectId,
                    tasks,
                });
            } finally {
                setProgress(undefined);
                void queryClient.invalidateQueries({ queryKey: taskKeys.all });
                if (action.kind === "sprint" || action.kind === "archive") {
                    void queryClient.invalidateQueries({
                        queryKey: sprintKeys.all,
                    });
                }
                if (action.kind === "assignee") {
                    // A new Assignee is enrolled as a Watcher.
                    void queryClient.invalidateQueries({
                        queryKey: notificationsKeys.all,
                    });
                }
            }
        },
        [projectId, queryClient]
    );

    return { progress, run };
}
