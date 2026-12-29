import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task } from "@/entities/task";
import type { useUpdateTask } from "@/features/tasks/model/use-update-task";
import type { RichTextEditorHandle } from "@/shared/ui/rich-text-editor";

import { useTasksUiStore } from "@/entities/task";
import { resolveDescriptionCommit } from "@/features/tasks/lib/resolve-description-commit";
import { TASK_DESCRIPTION_MAX_LENGTH } from "@/features/tasks/model/constants";

/**
 * The open Task's Title and Description as they are being edited, and saving
 * them. The drafts start over when another Task opens; a saved change from
 * elsewhere shows up unless the field has an edit of its own.
 */
export function useTaskDraft({
    canEdit,
    detailsLoaded,
    savedDescription,
    task,
    updateTaskDetails,
}: {
    canEdit: boolean;
    /** Task details have loaded, so there is a saved Description to compare to. */
    detailsLoaded: boolean;
    savedDescription: string;
    task: Task | undefined;
    updateTaskDetails: ReturnType<typeof useUpdateTask>["updateTaskDetails"];
}) {
    const { t } = useTranslation("board");
    const taskId = task?.id;
    const savedTitle = task?.title;
    const selectTask = useTasksUiStore((state) => state.selectTask);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [titleDirty, setTitleDirty] = useState(false);
    const [descriptionDirty, setDescriptionDirty] = useState(false);
    const descriptionEditorReference = useRef<RichTextEditorHandle>(null);
    /**
     * The person changed the Description since it was opened or last saved.
     * A ref, not state: a blur can commit in the same turn as the edit.
     */
    const descriptionEditedReference = useRef(false);

    useEffect(() => {
        if (!task) return;
        setTitle(task.title);
        setDescription(savedDescription);
        setTitleDirty(false);
        setDescriptionDirty(false);
        descriptionEditedReference.current = false;
        // Only another Task resets the drafts: a save or a change from
        // elsewhere to this one must not drop an edit in progress.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskId]);

    useEffect(() => {
        if (savedTitle === undefined || titleDirty) return;
        setTitle(savedTitle);
    }, [savedTitle, taskId, titleDirty]);

    useEffect(() => {
        if (taskId === undefined || descriptionDirty) return;
        setDescription(savedDescription);
    }, [savedDescription, taskId, descriptionDirty]);

    const commitTitle = () => {
        if (!task || !canEdit) return;
        const next = title.trim();
        if (!next || next === task.title) {
            setTitle(task.title);
            setTitleDirty(false);
            return;
        }
        setTitleDirty(false);
        updateTaskDetails(task.id, { title: next });
    };

    const commitDescription = async (nextDescription?: string) => {
        // Before the saved Description loads there is nothing to compare to.
        if (!task || !canEdit || !detailsLoaded) return;
        const next =
            nextDescription ??
            (await descriptionEditorReference.current?.waitForIdle()) ??
            description;
        const current = savedDescription;
        const commit = resolveDescriptionCommit({
            current,
            edited: descriptionEditedReference.current,
            maxLength: TASK_DESCRIPTION_MAX_LENGTH,
            next,
        });
        descriptionEditedReference.current = false;
        setDescriptionDirty(false);
        if (commit.kind === "unchanged") return;
        if (commit.kind === "too_long") {
            toast.error(t("fields.descriptionTooLong"));
            setDescription(current);
            return;
        }
        updateTaskDetails(task.id, { description: commit.description });
    };

    /**
     * A #Task mention clicked in the Description: save the text being edited
     * first, since opening the other Task resets the draft (#444 CL-5).
     */
    const openMentionedTask = async (mentionedTaskId: string) => {
        await commitDescription();
        selectTask(mentionedTaskId);
    };

    const changeTitle = (value: string) => {
        setTitleDirty(true);
        setTitle(value.replaceAll("\n", " "));
    };

    const changeDescription = (value: string) => {
        descriptionEditedReference.current = true;
        setDescriptionDirty(true);
        setDescription(value);
    };

    return {
        changeDescription,
        changeTitle,
        commitDescription,
        commitTitle,
        description,
        descriptionDirty,
        descriptionEditorReference,
        openMentionedTask,
        title,
    };
}
