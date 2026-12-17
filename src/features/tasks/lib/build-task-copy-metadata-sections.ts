import type { TFunction } from "i18next";

import type { Task, TaskLinkPeer } from "@/entities/task";
import type { TaskCopySection } from "@/features/tasks/lib/format-task-copy-text";
import type { TaskCopyMetadataFields } from "@/features/tasks/model/task-drawer-preferences-store";

import { formatDeadlineLong } from "@/features/tasks/lib/format-deadline";
import {
    formatTaskCopyRelatedTaskLines,
    formatTaskCopySubtaskLines,
} from "@/features/tasks/lib/format-task-copy-text";
import { subtasksOf } from "@/features/tasks/lib/task-structure";
import { appLocale } from "@/shared/lib/app-locale";

/** The "name: value" lines of a copied Task, for the fields the user chose. */
export function buildTaskCopyMetadataSections({
    boardName,
    copyMetadataFields,
    labelNames,
    projectTasks,
    relatedTasks,
    sprintName,
    statusName,
    t,
    task,
}: {
    boardName: string | undefined;
    copyMetadataFields: TaskCopyMetadataFields;
    labelNames: string[];
    /** Where the Task's Subtasks are looked up. */
    projectTasks: Task[];
    relatedTasks: TaskLinkPeer[];
    sprintName: string | undefined;
    statusName: string;
    t: TFunction<"board">;
    task: Task;
}): TaskCopySection[] {
    const metadataSections: TaskCopySection[] = [];
    if (copyMetadataFields.status) {
        metadataSections.push({
            name: t("fields.status"),
            value: statusName,
        });
    }
    if (copyMetadataFields.board) {
        metadataSections.push({
            name: t("fields.board"),
            value: boardName ?? "",
        });
    }
    if (copyMetadataFields.priority) {
        metadataSections.push({
            name: t("fields.priority"),
            value: task.priority
                ? t(`priority.${task.priority}`)
                : t("priority.none"),
        });
    }
    if (copyMetadataFields.estimate) {
        metadataSections.push({
            name: t("fields.estimate"),
            value:
                task.estimate === undefined
                    ? t("estimate.none")
                    : t("estimate.points", { count: task.estimate }),
        });
    }
    if (copyMetadataFields.deadline) {
        metadataSections.push({
            name: t("fields.deadline"),
            value: task.deadline
                ? formatDeadlineLong(task.deadline, appLocale())
                : "",
        });
    }
    if (copyMetadataFields.author) {
        metadataSections.push({
            name: t("fields.author"),
            value: task.author?.name ?? t("fields.memberNone"),
        });
    }
    if (copyMetadataFields.assignee) {
        metadataSections.push({
            name: t("fields.assignee"),
            value: task.assignee?.name ?? t("fields.memberNone"),
        });
    }
    if (copyMetadataFields.labels) {
        metadataSections.push({
            name: t("fields.labels"),
            value: labelNames.join(", "),
        });
    }
    if (copyMetadataFields.sprint) {
        metadataSections.push({
            name: t("fields.sprint"),
            value: sprintName ?? t("sprints.backlog"),
        });
    }
    if (copyMetadataFields.subtasks) {
        const childTasks = subtasksOf(task.id, projectTasks).filter(
            (child) => child.archivedAt == undefined
        );
        metadataSections.push({
            name: t("fields.subtasks"),
            value: formatTaskCopySubtaskLines(childTasks),
        });
    }
    if (copyMetadataFields.relatedTasks) {
        metadataSections.push({
            name: t("fields.relatedTasks"),
            value: formatTaskCopyRelatedTaskLines(relatedTasks, {
                blockedBy: t("taskLinks.blockedBy"),
                blocks: t("taskLinks.blocks"),
                relatesTo: t("taskLinks.relatesTo"),
            }),
        });
    }
    return metadataSections;
}
