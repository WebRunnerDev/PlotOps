import { useTranslation } from "react-i18next";

import type {
    ProjectEpic,
    Task,
    TaskPriority,
    TaskType,
} from "@/entities/task";
import type { BoardColumn, ProjectBoardRecord } from "@/features/boards";
import type { TaskDrawerAccess } from "@/features/tasks/lib/resolve-task-drawer-access";
import type { useTaskBoardMove } from "@/features/tasks/model/use-task-board-move";
import type { useUpdateTask } from "@/features/tasks/model/use-update-task";

import { columnDisplayName } from "@/entities/board-column";
import { TASK_ESTIMATE_VALUES } from "@/entities/task";
import { TASK_PRIORITIES } from "@/features/tasks/model/constants";
import { TaskDeadlineField } from "@/features/tasks/ui/task-deadline-field";
import {
    FIELD_CONTROL_CLASS,
    FIELD_LABEL_CLASS,
} from "@/features/tasks/ui/task-drawer-classes";
import { TaskTypeField } from "@/features/tasks/ui/task-epic-fields";
import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
} from "@/shared/shadcn/ui/combobox";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";

const PRIORITY_NONE = "__none__";
const ESTIMATE_NONE = "__none__";

/** Type, Status, Board, Priority, Estimate and Deadline. */
export function TaskDrawerFields({
    access,
    boardMove,
    boardName,
    boards,
    canChangeType,
    columns,
    epicsById,
    onTypeChange,
    statusColumn,
    structureTasks,
    task,
    updateTaskDetails,
    updateTaskStatus,
}: {
    access: TaskDrawerAccess;
    boardMove: ReturnType<typeof useTaskBoardMove>;
    boardName: string | undefined;
    boards: ProjectBoardRecord[];
    canChangeType: boolean;
    columns: BoardColumn[];
    epicsById: ReadonlyMap<string, ProjectEpic>;
    onTypeChange: (to: TaskType) => void;
    statusColumn: BoardColumn | undefined;
    /** Board and Project Tasks: an Epic cannot have Subtasks. */
    structureTasks: Task[];
    task: Task;
    updateTaskDetails: ReturnType<typeof useUpdateTask>["updateTaskDetails"];
    updateTaskStatus: ReturnType<typeof useUpdateTask>["updateTaskStatus"];
}) {
    const { t } = useTranslation("board");
    const { canEdit, canManageEpics, canSetEstimate, isArchived } = access;
    const { isLoadingMoveColumns, isMoving, openMoveToBoard } = boardMove;
    const isEpic = task.type === "epic";
    const epic = epicsById.get(task.id);
    return (
        <div className="grid min-w-0 grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-type">
                    {t("fields.type")}
                </Label>
                <TaskTypeField
                    canEdit={canChangeType}
                    canManageEpics={canManageEpics}
                    className={FIELD_CONTROL_CLASS}
                    epicTaskCount={epic?.taskCount ?? 0}
                    id="task-type"
                    onChange={onTypeChange}
                    task={task}
                    tasks={structureTasks}
                />
            </div>

            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-status">
                    {t("fields.status")}
                </Label>
                {isArchived ? (
                    <Input
                        className={FIELD_CONTROL_CLASS}
                        disabled
                        id="task-status"
                        readOnly
                        value={t("archive.badge")}
                    />
                ) : (
                    <Combobox
                        disabled={!canEdit}
                        isItemEqualToValue={(a, b) => a.id === b.id}
                        items={columns}
                        itemToStringLabel={(item) => columnDisplayName(item, t)}
                        onValueChange={(value) => {
                            if (value && canEdit) {
                                updateTaskStatus(task.id, value.id);
                            }
                        }}
                        value={statusColumn ?? null}
                    >
                        <ComboboxInput
                            className={FIELD_CONTROL_CLASS}
                            id="task-status"
                        />
                        <ComboboxContent>
                            <ComboboxEmpty>
                                {t("columns.noResults")}
                            </ComboboxEmpty>
                            <ComboboxList>
                                {(column: BoardColumn) => (
                                    <ComboboxItem
                                        key={column.id}
                                        value={column}
                                    >
                                        {columnDisplayName(column, t)}
                                    </ComboboxItem>
                                )}
                            </ComboboxList>
                        </ComboboxContent>
                    </Combobox>
                )}
            </div>

            {boards.length > 1 ? (
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label className={FIELD_LABEL_CLASS} htmlFor="task-board">
                        {t("fields.board")}
                    </Label>
                    <Select
                        disabled={!canEdit || isLoadingMoveColumns || isMoving}
                        key={task.id}
                        onValueChange={(value) => {
                            if (
                                typeof value !== "string" ||
                                value === task.boardId
                            ) {
                                return;
                            }
                            void openMoveToBoard(value);
                        }}
                        value={task.boardId}
                    >
                        <SelectTrigger
                            className={FIELD_CONTROL_CLASS}
                            id="task-board"
                        >
                            <span className="min-w-0 flex-1 truncate text-left">
                                {boardName ?? t("boards.loading")}
                            </span>
                        </SelectTrigger>
                        <SelectContent>
                            {boards.map((board) => (
                                <SelectItem key={board.id} value={board.id}>
                                    {board.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            ) : undefined}

            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-priority">
                    {t("fields.priority")}
                </Label>
                <Select
                    disabled={!canEdit}
                    onValueChange={(value) => {
                        if (typeof value !== "string") {
                            return;
                        }
                        updateTaskDetails(task.id, {
                            priority:
                                value === PRIORITY_NONE
                                    ? null
                                    : (value as TaskPriority),
                        });
                    }}
                    value={task.priority ?? PRIORITY_NONE}
                >
                    <SelectTrigger
                        className={FIELD_CONTROL_CLASS}
                        id="task-priority"
                    >
                        <span>
                            {task.priority
                                ? t(`priority.${task.priority}`)
                                : t("priority.none")}
                        </span>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        <SelectItem value={PRIORITY_NONE}>
                            {t("priority.none")}
                        </SelectItem>
                        {TASK_PRIORITIES.map((priority) => (
                            <SelectItem key={priority} value={priority}>
                                {t(`priority.${priority}`)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-estimate">
                    {t("fields.estimate")}
                </Label>
                {isEpic ? (
                    <Input
                        className={FIELD_CONTROL_CLASS}
                        disabled
                        id="task-estimate"
                        readOnly
                        title={t("epics.estimateRollupHint")}
                        value={t("epics.points", {
                            done: epic?.pointsDone ?? 0,
                            total: epic?.pointsTotal ?? 0,
                        })}
                    />
                ) : (
                    <Select
                        disabled={!canSetEstimate}
                        onValueChange={(value) => {
                            if (typeof value !== "string") {
                                return;
                            }
                            updateTaskDetails(task.id, {
                                estimate:
                                    value === ESTIMATE_NONE
                                        ? null
                                        : (Number(
                                              value
                                          ) as (typeof TASK_ESTIMATE_VALUES)[number]),
                            });
                        }}
                        value={
                            task.estimate === undefined
                                ? ESTIMATE_NONE
                                : String(task.estimate)
                        }
                    >
                        <SelectTrigger
                            className={FIELD_CONTROL_CLASS}
                            id="task-estimate"
                        >
                            <span>
                                {task.estimate === undefined
                                    ? t("estimate.none")
                                    : t("estimate.points", {
                                          count: task.estimate,
                                      })}
                            </span>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                            <SelectItem value={ESTIMATE_NONE}>
                                {t("estimate.none")}
                            </SelectItem>
                            {TASK_ESTIMATE_VALUES.map((points) => (
                                <SelectItem key={points} value={String(points)}>
                                    {t("estimate.points", {
                                        count: points,
                                    })}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS} htmlFor="task-deadline">
                    {t("fields.deadline")}
                </Label>
                <TaskDeadlineField
                    className={FIELD_CONTROL_CLASS}
                    disabled={!canEdit}
                    id="task-deadline"
                    onChange={(deadline) => {
                        updateTaskDetails(task.id, {
                            deadline,
                        });
                    }}
                    value={task.deadline}
                />
            </div>
        </div>
    );
}
