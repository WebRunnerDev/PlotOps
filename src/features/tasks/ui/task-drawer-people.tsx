import { useTranslation } from "react-i18next";

import type { ProjectEpic, Task } from "@/entities/task";
import type { ProjectLabel } from "@/features/labels";
import type { TaskDrawerAccess } from "@/features/tasks/lib/resolve-task-drawer-access";
import type { useUpdateTask } from "@/features/tasks/model/use-update-task";

import { TaskLabelsField } from "@/features/labels/ui";
import { TaskWatchersList } from "@/features/notifications/ui";
import {
    FIELD_CONTROL_CLASS,
    FIELD_LABEL_CLASS,
} from "@/features/tasks/ui/task-drawer-classes";
import {
    EpicColorField,
    TaskEpicField,
} from "@/features/tasks/ui/task-epic-fields";
import { TaskMemberField } from "@/features/tasks/ui/task-member-field";
import { Label } from "@/shared/shadcn/ui/label";

/** Epic, author, assignee, watchers and labels of the open Task. */
export function TaskDrawerPeople({
    access,
    epics,
    epicsById,
    projectId,
    projectLabels,
    task,
    updateTaskDetails,
}: {
    access: TaskDrawerAccess;
    epics: ProjectEpic[];
    epicsById: ReadonlyMap<string, ProjectEpic>;
    projectId: string;
    projectLabels: ProjectLabel[];
    task: Task;
    updateTaskDetails: ReturnType<typeof useUpdateTask>["updateTaskDetails"];
}) {
    const { t } = useTranslation("board");
    const { canCreateLabels, canEdit } = access;
    const isEpic = task.type === "epic";
    return (
        <>
            <div className="flex min-w-0 flex-col gap-1.5">
                <Label
                    className={FIELD_LABEL_CLASS}
                    htmlFor="task-epic"
                    id="task-epic-label"
                >
                    {isEpic ? t("epics.color") : t("epics.field")}
                </Label>
                {isEpic ? (
                    <EpicColorField
                        canEdit={canEdit}
                        labelledBy="task-epic-label"
                        onChange={(epicColor) => {
                            updateTaskDetails(task.id, { epicColor });
                        }}
                        value={task.epicColor}
                    />
                ) : (
                    <TaskEpicField
                        canEdit={canEdit}
                        className={FIELD_CONTROL_CLASS}
                        epics={epics}
                        epicsById={epicsById}
                        id="task-epic"
                        onChange={(epicId) => {
                            updateTaskDetails(task.id, { epicId });
                        }}
                        task={task}
                    />
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <Label className={FIELD_LABEL_CLASS} htmlFor="task-author">
                        {t("fields.author")}
                    </Label>
                    <TaskMemberField
                        disabled={!canEdit}
                        id="task-author"
                        onChange={(author) => {
                            updateTaskDetails(task.id, {
                                author,
                            });
                        }}
                        projectId={projectId}
                        value={task.author}
                    />
                </div>

                <div className="flex flex-col gap-1.5">
                    <Label
                        className={FIELD_LABEL_CLASS}
                        htmlFor="task-assignee"
                    >
                        {t("fields.assignee")}
                    </Label>
                    <TaskMemberField
                        disabled={!canEdit}
                        id="task-assignee"
                        onChange={(assignee) => {
                            updateTaskDetails(task.id, {
                                assignee,
                            });
                        }}
                        projectId={projectId}
                        value={task.assignee}
                    />
                </div>
            </div>

            <TaskWatchersList projectId={projectId} taskId={task.id} />

            <div className="flex flex-col gap-1.5">
                <Label className={FIELD_LABEL_CLASS}>
                    {t("fields.labels")}
                </Label>
                <TaskLabelsField
                    allowCreate={canCreateLabels}
                    disabled={!canEdit}
                    labels={projectLabels}
                    onLabelIdsChange={(labelIds) => {
                        updateTaskDetails(task.id, {
                            labelIds,
                        });
                    }}
                    projectId={projectId}
                    selectedIds={task.labelIds ?? []}
                />
            </div>
        </>
    );
}
