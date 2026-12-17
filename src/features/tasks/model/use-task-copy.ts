import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskLinkPeer } from "@/entities/task";
import type { BoardColumn } from "@/features/boards";
import type { ProjectLabel } from "@/features/labels";

import { columnDisplayName } from "@/entities/board-column";
import {
    useProjectCustomFields,
    useTaskCustomFieldValues,
} from "@/features/custom-fields";
import { buildTaskCopyMetadataSections } from "@/features/tasks/lib/build-task-copy-metadata-sections";
import { buildTaskShareUrl } from "@/features/tasks/lib/build-task-share-url";
import {
    buildTaskCopySections,
    formatTaskCopyHtml,
    formatTaskCopyText,
} from "@/features/tasks/lib/format-task-copy-text";
import { useTaskDrawerPreferencesStore } from "@/features/tasks/model/task-drawer-preferences-store";
import { useTaskSprintsPort } from "@/features/tasks/model/task-sprints-port";
import { copyRichTextToClipboard } from "@/shared/ui/rich-text-editor/copy-rich-text";

/** "Copy link" and "Copy all" of the open Task, with their "copied" marks. */
export function useTaskCopy({
    boardId,
    boardName,
    description,
    detailsLoaded,
    isArchived,
    projectId,
    projectLabels,
    projectSlug,
    projectTasks,
    relatedTasks,
    statusColumn,
    task,
    title,
}: {
    boardId: string;
    boardName: string | undefined;
    /** The Description and Title drafts, not the saved ones. */
    description: string;
    detailsLoaded: boolean;
    isArchived: boolean;
    projectId: string;
    projectLabels: ProjectLabel[];
    projectSlug: string;
    /** Where the Task's Subtasks are looked up. */
    projectTasks: Task[];
    relatedTasks: TaskLinkPeer[];
    statusColumn: BoardColumn | undefined;
    task: Task | undefined;
    title: string;
}) {
    const { t } = useTranslation("board");
    const copyIncludeTaskKey = useTaskDrawerPreferencesStore(
        (state) => state.copyIncludeTaskKey
    );
    const copyIncludeTaskType = useTaskDrawerPreferencesStore(
        (state) => state.copyIncludeTaskType
    );
    const copyMetadataFields = useTaskDrawerPreferencesStore(
        (state) => state.copyMetadataFields
    );
    const sprintsPort = useTaskSprintsPort();
    const { data: boardSprints = [] } = sprintsPort.useBoardSprints(boardId);
    const { fields: customFields } = useProjectCustomFields(projectId);
    const { valueByFieldId } = useTaskCustomFieldValues(task?.id ?? "");
    const [copiedTaskText, setCopiedTaskText] = useState(false);
    const [copiedTaskLink, setCopiedTaskLink] = useState(false);

    useEffect(() => {
        setCopiedTaskText(false);
        setCopiedTaskLink(false);
    }, [task?.id]);

    const handleCopyTaskLink = async () => {
        if (!task) return;

        const url = buildTaskShareUrl({
            projectSlug,
            taskKey: task.key,
        });

        try {
            await navigator.clipboard.writeText(url);
            setCopiedTaskLink(true);
            toast.success(t("fields.copiedTaskLink"));
            globalThis.setTimeout(() => setCopiedTaskLink(false), 1500);
        } catch {
            toast.error(t("copyFailed"));
        }
    };

    const handleCopyTaskText = async () => {
        // Description and Task Links are not in the copy until they load.
        if (!task || !detailsLoaded) return;

        const labelNames = (task.labelIds ?? [])
            .map(
                (labelId) =>
                    projectLabels.find((label) => label.id === labelId)?.name
            )
            .filter((name) => name !== undefined);
        const sprintName = task.sprintId
            ? boardSprints.find((sprint) => sprint.id === task.sprintId)?.name
            : undefined;

        const metadataSections = buildTaskCopyMetadataSections({
            boardName,
            copyMetadataFields,
            labelNames,
            projectTasks,
            relatedTasks,
            sprintName,
            statusName: isArchived
                ? t("archive.badge")
                : statusColumn
                  ? columnDisplayName(statusColumn, t)
                  : "",
            t,
            task,
        });

        const sections = buildTaskCopySections({
            customFields,
            description,
            descriptionFallbackLabel: t("fields.description"),
            includeTaskKey: copyIncludeTaskKey,
            includeTaskType: copyIncludeTaskType,
            metadataSections,
            taskKey: task.key,
            taskType: task.type,
            taskTypeLabel: t(`taskType.${task.type}`),
            taskTypeSectionName: t("fields.type"),
            title,
            titleLabel: t("fields.title"),
            valueByFieldId,
        });
        const plain = formatTaskCopyText(sections);
        const html = formatTaskCopyHtml(sections);
        if (!plain && !html) return;

        const copied = await copyRichTextToClipboard(html, plain);
        if (!copied) {
            toast.error(t("copyFailed"));
            return;
        }

        setCopiedTaskText(true);
        toast.success(t("fields.copiedTaskContent"));
        globalThis.setTimeout(() => setCopiedTaskText(false), 1500);
    };

    return {
        copiedTaskLink,
        copiedTaskText,
        handleCopyTaskLink,
        handleCopyTaskText,
    };
}
