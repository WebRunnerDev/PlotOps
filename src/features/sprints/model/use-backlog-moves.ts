import type { RowSelectionState } from "@tanstack/react-table";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task } from "@/entities/task";

import { useSprintMutations } from "@/features/sprints/model/use-sprints";
import { useProjectEpics, useUpdateTask } from "@/features/tasks";

/**
 * Selected rows and moving Tasks between the Backlog, Sprints and Epics, by
 * drag or from the selection bar. Call it once, in the page: the moves go
 * through one queue, and the selection outlives a load error.
 */
export function useBacklogMoves({
    boardId,
    projectId,
    tasks,
}: {
    boardId: string;
    projectId: string;
    tasks: Task[];
}) {
    const { t } = useTranslation("board");
    const { updateTaskDetails } = useUpdateTask(projectId, boardId);
    const { epicsById } = useProjectEpics(projectId);
    const { moveTasks, moveTasksToSprint } = useSprintMutations(
        projectId,
        boardId
    );
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [bulkMoveValue, setBulkMoveValue] = useState<string | undefined>();

    useEffect(() => {
        setRowSelection({});
        setBulkMoveValue(undefined);
    }, [boardId]);

    const selectedCount = Object.values(rowSelection).filter(Boolean).length;

    const handleMoveMany = async (
        taskIds: string[],
        targetSprintId: null | string
    ) => {
        try {
            const updates = await moveTasksToSprint(taskIds, targetSprintId);
            if (updates.length === 0) return;

            const movingIds = updates.map((update) => update.taskId);
            setRowSelection((previous) => {
                const next = { ...previous };
                for (const id of movingIds) {
                    delete next[id];
                }
                return next;
            });
            setBulkMoveValue(undefined);
        } catch {
            toast.error(
                taskIds.length > 1
                    ? t("sprints.moveManyFailed")
                    : t("sprints.moveFailed")
            );
        }
    };

    const handleAddToEpic = (taskIds: string[], epicId: string) => {
        const epic = epicsById.get(epicId);
        if (!epic) return;
        let added = 0;
        let skippedSubtasks = 0;
        for (const id of taskIds) {
            const task = tasks.find((item) => item.id === id);
            if (!task || task.epicId === epicId) continue;
            // Subtasks follow their Parent Task's Epic (ADR 0031).
            if (task.parentId !== undefined) {
                skippedSubtasks += 1;
                continue;
            }
            updateTaskDetails(id, { epicId });
            added += 1;
        }
        if (added > 0) {
            toast.success(
                t("epics.addedToEpic", { count: added, title: epic.title })
            );
            setRowSelection({});
        }
        if (skippedSubtasks > 0) {
            toast.message(t("epics.subtasksFollowParent"));
        }
    };

    const handleBulkMove = (targetValue: string | undefined) => {
        setBulkMoveValue(targetValue);
        if (!targetValue) return;
        const selectedIds = Object.keys(rowSelection).filter(
            (id) => rowSelection[id]
        );
        void handleMoveMany(
            selectedIds,
            targetValue === "backlog" ? null : targetValue
        );
    };

    return {
        bulkMoveValue,
        handleAddToEpic,
        handleBulkMove,
        handleMoveMany,
        isMoving: moveTasks.isPending,
        rowSelection,
        selectedCount,
        setRowSelection,
    };
}
