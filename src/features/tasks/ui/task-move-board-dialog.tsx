import { useTranslation } from "react-i18next";

import type { Task, TaskStatus } from "@/entities/task";
import type { useTaskBoardMove } from "@/features/tasks/model/use-task-board-move";

import { columnDisplayName } from "@/entities/board-column";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/shadcn/ui/alert-dialog";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";

/** Confirms moving the Task to another Board and asks for its column and Sprint. */
export function TaskMoveBoardDialog({
    boardMove,
    canMoveToSprint,
    movingSubtaskCount,
    task,
}: {
    boardMove: ReturnType<typeof useTaskBoardMove>;
    canMoveToSprint: boolean;
    movingSubtaskCount: number;
    task: Task | undefined;
}) {
    const { t } = useTranslation("board");
    const {
        chooseMoveColumn,
        chooseMoveSprint,
        closeMoveDialog,
        handleConfirmMove,
        isMoving,
        movePlanningSprints,
        moveTarget,
    } = boardMove;
    const moveToColumn = moveTarget?.columns.find(
        (column) => column.id === moveTarget.columnId
    );
    const moveToColumnName = moveToColumn
        ? columnDisplayName(moveToColumn, t)
        : "";
    const moveToSprintName =
        moveTarget?.sprintId == undefined
            ? t("sprints.backlog")
            : (movePlanningSprints.find(
                  (sprint) => sprint.id === moveTarget.sprintId
              )?.name ?? t("sprints.backlog"));
    return (
        <AlertDialog
            onOpenChange={(open) => {
                if (!open) closeMoveDialog();
            }}
            open={moveTarget !== null}
        >
            <AlertDialogContent
                className="min-w-0 overflow-hidden sm:max-w-sm"
                size="sm"
            >
                <AlertDialogHeader className="min-w-0">
                    <AlertDialogTitle className="max-w-full wrap-anywhere">
                        {t("boards.moveTitle", {
                            board: moveTarget?.boardName ?? "",
                        })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {t("boards.moveDescription")}
                    </AlertDialogDescription>
                </AlertDialogHeader>

                {movingSubtaskCount > 0 ? (
                    <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
                        {t("boards.moveWithSubtasks", {
                            count: movingSubtaskCount,
                        })}
                    </p>
                ) : undefined}

                {task?.sprintId &&
                (!canMoveToSprint || moveTarget?.sprintId == undefined) ? (
                    <p className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
                        {t("boards.moveClearsSprint")}
                    </p>
                ) : undefined}

                {moveTarget ? (
                    <div className="flex min-w-0 flex-col gap-2">
                        <Label htmlFor="move-task-column">
                            {t("boards.moveToColumn")}
                        </Label>
                        <Select
                            onValueChange={(value) => {
                                if (typeof value !== "string") return;
                                chooseMoveColumn(value as TaskStatus);
                            }}
                            value={moveTarget.columnId}
                        >
                            <SelectTrigger
                                className="w-full min-w-0 overflow-hidden"
                                id="move-task-column"
                            >
                                <span className="min-w-0 flex-1 truncate">
                                    {moveToColumnName}
                                </span>
                            </SelectTrigger>
                            <SelectContent alignItemWithTrigger={false}>
                                {moveTarget.columns.map((column) => (
                                    <SelectItem
                                        key={column.id}
                                        value={column.id}
                                    >
                                        {columnDisplayName(column, t)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                ) : undefined}

                {moveTarget && canMoveToSprint ? (
                    <div className="flex min-w-0 flex-col gap-2">
                        <Label htmlFor="move-task-sprint">
                            {t("boards.moveToSprint")}
                        </Label>
                        <Select
                            onValueChange={(value) => {
                                if (typeof value !== "string") return;
                                chooseMoveSprint(
                                    value === "backlog" ? null : value
                                );
                            }}
                            value={moveTarget.sprintId ?? "backlog"}
                        >
                            <SelectTrigger
                                className="w-full min-w-0 overflow-hidden"
                                id="move-task-sprint"
                            >
                                <span className="min-w-0 flex-1 truncate">
                                    {moveToSprintName}
                                </span>
                            </SelectTrigger>
                            <SelectContent alignItemWithTrigger={false}>
                                <SelectItem value="backlog">
                                    {t("sprints.backlog")}
                                </SelectItem>
                                {movePlanningSprints.map((sprint) => (
                                    <SelectItem
                                        key={sprint.id}
                                        value={sprint.id}
                                    >
                                        {sprint.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                ) : undefined}

                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isMoving}>
                        {t("boards.cancel")}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isMoving || !moveTarget?.columnId}
                        onClick={() => {
                            void handleConfirmMove();
                        }}
                    >
                        {t("boards.moveConfirm")}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
