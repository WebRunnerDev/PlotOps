import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Task, TaskType } from "@/entities/task";
import type { TaskTypeChangeRequest } from "@/features/custom-fields/ui";
import type { useUpdateTask } from "@/features/tasks/model/use-update-task";

import {
    customFieldDisplayName,
    useTaskTypeChangeCheck,
} from "@/features/custom-fields";

/**
 * Changing the open Task's type: at once, or after the user confirms when the
 * new type hides Custom fields that have a value.
 */
export function useTaskTypeChange({
    description,
    projectId,
    task,
    updateTaskDetails,
}: {
    /** The Description draft, not the saved one. */
    description: string;
    projectId: string;
    task: Task | undefined;
    updateTaskDetails: ReturnType<typeof useUpdateTask>["updateTaskDetails"];
}) {
    const { t } = useTranslation("board");
    const typeChangeCheck = useTaskTypeChangeCheck({
        projectId,
        taskId: task?.id ?? "",
    });
    // The request outlives `open` so the dialog keeps its text while closing.
    const [typeChange, setTypeChange] = useState<{
        open: boolean;
        request?: TaskTypeChangeRequest;
    }>({ open: false });

    // Filled Custom fields the new type hides: ask first, so the values do
    // not look lost (they stay on the Task and come back with the old type).
    const requestTypeChange = (to: TaskType) => {
        if (!task) return;
        const hidden = typeChangeCheck.hiddenFields({
            description,
            from: task.type,
            to,
        });
        if (hidden.length === 0) {
            updateTaskDetails(task.id, { type: to });
            return;
        }
        setTypeChange({
            open: true,
            request: {
                fieldNames: hidden.map((field) =>
                    customFieldDisplayName(field, t("fields.description"))
                ),
                from: task.type,
                taskId: task.id,
                to,
            },
        });
    };

    const cancelTypeChange = () => {
        setTypeChange((current) => ({ ...current, open: false }));
    };

    const confirmTypeChange = (request: TaskTypeChangeRequest) => {
        setTypeChange((current) => ({ ...current, open: false }));
        updateTaskDetails(request.taskId, { type: request.to });
    };

    return {
        cancelTypeChange,
        confirmTypeChange,
        requestTypeChange,
        typeChange,
        typeChangeCheck,
    };
}
