import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskStatus } from "@/entities/task";
import type { BoardColumn, ProjectBoardRecord } from "@/features/boards";

import { useTasksUiStore } from "@/entities/task";
import { resolveBoardsProvider } from "@/features/boards";
import { isGuest } from "@/features/guest-mode";
import { remapTaskStatusForBoard } from "@/features/tasks/lib/remap-task-status-for-board";
import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
    subtaskLeftBehindFromError,
    taskDoneRefusalFromError,
} from "@/features/tasks/lib/task-structure";
import { toastTaskDoneRefusal } from "@/features/tasks/lib/toast-task-done-refusal";
import { loadMoveTargetColumns } from "@/features/tasks/model/load-move-target-columns";
import { useTaskSprintsPort } from "@/features/tasks/model/task-sprints-port";
import { useMoveTaskToBoard } from "@/features/tasks/model/use-move-task-to-board";

type MoveBoardTarget = {
    boardId: string;
    boardName: string;
    columnId: TaskStatus;
    columns: BoardColumn[];
    /** Draft/Active Sprint on the target Board; null → Backlog. */
    sprintId: null | string;
};

/**
 * Moving the open Task to another Board: the Board picked in the fields, the
 * column and Sprint chosen in the dialog, and the move. Call it once, in the
 * drawer: the Board field and the dialog share its state.
 */
export function useTaskBoardMove({
    boardId,
    boards,
    canMoveToSprint,
    columns,
    projectId,
    task,
}: {
    boardId: string;
    boards: ProjectBoardRecord[];
    canMoveToSprint: boolean;
    columns: BoardColumn[];
    projectId: string;
    task: Task | undefined;
}) {
    const { t } = useTranslation("board");
    const isGuestSessionActive = isGuest();
    const queryClient = useQueryClient();
    const { moveTaskToOtherBoard } = useMoveTaskToBoard(projectId, boardId);
    const navigate = useNavigate();
    const clearSelectedTask = useTasksUiStore(
        (state) => state.clearSelectedTask
    );
    const sprintsPort = useTaskSprintsPort();
    const [moveTarget, setMoveTarget] = useState<MoveBoardTarget | null>(null);
    const [isMoving, setIsMoving] = useState(false);
    const [isLoadingMoveColumns, setIsLoadingMoveColumns] = useState(false);
    const { data: moveTargetSprints = [] } = sprintsPort.useBoardSprints(
        moveTarget?.boardId ?? ""
    );
    const movePlanningSprints = useMemo(
        () =>
            moveTargetSprints.filter(
                (sprint) =>
                    sprint.state === "draft" || sprint.state === "active"
            ),
        [moveTargetSprints]
    );
    const isArchived = Boolean(task?.archivedAt);

    const openMoveToBoard = async (targetBoardId: string) => {
        if (
            !task ||
            isArchived ||
            targetBoardId === task.boardId ||
            isLoadingMoveColumns
        )
            return;

        setIsLoadingMoveColumns(true);
        try {
            const targetColumns = await loadMoveTargetColumns(
                queryClient,
                resolveBoardsProvider(isGuestSessionActive),
                projectId,
                targetBoardId
            );
            if (targetColumns.length === 0) {
                toast.error(t("boards.taskMoveFailed"));
                return;
            }

            const remappedStatus = remapTaskStatusForBoard(
                task.status,
                columns,
                targetColumns
            );

            setMoveTarget({
                boardId: targetBoardId,
                boardName:
                    boards.find((board) => board.id === targetBoardId)?.name ??
                    "",
                columnId: remappedStatus,
                columns: targetColumns.map((column) => ({
                    id: column.id as TaskStatus,
                    isDone: column.isDone,
                    name: column.name,
                })),
                sprintId: null,
            });
        } catch {
            toast.error(t("boards.taskMoveFailed"));
        } finally {
            setIsLoadingMoveColumns(false);
        }
    };

    const handleConfirmMove = async () => {
        if (!task || !moveTarget || isMoving) return;

        setIsMoving(true);
        try {
            await moveTaskToOtherBoard(
                task.id,
                moveTarget.boardId,
                moveTarget.columnId,
                canMoveToSprint ? moveTarget.sprintId : null
            );
            setMoveTarget(null);
            clearSelectedTask();
            toast.success(t("boards.taskMoved"));
            void navigate({
                params: {
                    boardId: moveTarget.boardId,
                    projectId,
                },
                to: "/projects/$projectId/boards/$boardId",
            });
        } catch (error) {
            const doneReason = taskDoneRefusalFromError(error);
            if (doneReason) {
                toastTaskDoneRefusal(t, doneReason);
                return;
            }
            if (subtaskLeftBehindFromError(error)) {
                // The move refetched the Boards on failure: the dialog now
                // counts the Subtasks that will move.
                toast.error(t("boards.taskMoveSubtasksChanged"));
                return;
            }
            const reason = parentGateRefusalFromError(error);
            toast.error(
                reason
                    ? t(PARENT_GATE_TOAST_KEY[reason])
                    : t("boards.taskMoveFailed")
            );
        } finally {
            setIsMoving(false);
        }
    };

    const closeMoveDialog = () => {
        if (!isMoving) setMoveTarget(null);
    };

    const chooseMoveColumn = (columnId: TaskStatus) => {
        setMoveTarget((current) =>
            current ? { ...current, columnId } : current
        );
    };

    const chooseMoveSprint = (sprintId: null | string) => {
        setMoveTarget((current) =>
            current ? { ...current, sprintId } : current
        );
    };

    return {
        chooseMoveColumn,
        chooseMoveSprint,
        closeMoveDialog,
        handleConfirmMove,
        isLoadingMoveColumns,
        isMoving,
        movePlanningSprints,
        moveTarget,
        openMoveToBoard,
    };
}
