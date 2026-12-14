import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";

import type {
    CustomFieldTaskType,
    TaskCustomFieldValue,
} from "@/features/custom-fields/model/types";

import { filledFieldsHiddenByTypeChange } from "@/features/custom-fields/lib/hidden-by-type-change";
import { customFieldKeys } from "@/features/custom-fields/model/query-keys";
import { useProjectCustomFields } from "@/features/custom-fields/model/use-project-custom-fields";
import { useTaskCustomFieldValues } from "@/features/custom-fields/model/use-task-custom-field-values";
import { resolveQueryLoadView } from "@/shared/lib/query-load-view";

/**
 * Which filled Custom fields a Task type change would hide, read from what
 * the fields show at the pick: the drafts `TaskCustomFieldsSection` reports
 * through `onDraftChange` (typed and not saved yet, or still saving) over the
 * saved values. `ready` is false while the field definitions or values load
 * or failed; the Type select stays disabled then, so a change never skips the
 * check (`query-load-view.ts`).
 */
export function useTaskTypeChangeCheck({
    projectId,
    taskId,
}: {
    projectId: string;
    taskId: string;
}) {
    const queryClient = useQueryClient();
    const { fields, load: fieldsLoad } = useProjectCustomFields(projectId);
    const { load: valuesLoad } = useTaskCustomFieldValues(taskId);
    // Mirrors the inputs, not the render: read only when a type is picked.
    const drafts = useRef(new Map<string, string>());

    const onDraftChange = useCallback((fieldId: string, draft?: string) => {
        if (draft === undefined) drafts.current.delete(fieldId);
        else drafts.current.set(fieldId, draft);
    }, []);

    const hiddenFields = ({
        description,
        from,
        to,
    }: {
        /** The Description as its editor shows it. */
        description: string;
        from: CustomFieldTaskType;
        to: CustomFieldTaskType;
    }) => {
        // From the cache, not this render: a save that resolved a moment ago
        // already dropped its draft and is in the cache before a re-render.
        const saved =
            queryClient.getQueryData<TaskCustomFieldValue[]>(
                customFieldKeys.taskValues(taskId)
            ) ?? [];
        return filledFieldsHiddenByTypeChange({
            description,
            draftByFieldId: drafts.current,
            fields,
            from,
            to,
            valueByFieldId: new Map(
                saved.map((row) => [row.fieldId, row.value] as const)
            ),
        });
    };

    return {
        hiddenFields,
        onDraftChange,
        ready:
            resolveQueryLoadView({
                fields: fieldsLoad,
                values: valuesLoad,
            }).kind === "ready",
    };
}
