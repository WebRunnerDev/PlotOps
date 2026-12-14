import type { QueryClient } from "@tanstack/react-query";

import type { CustomFieldsProvider } from "@/features/custom-fields/api/custom-fields-provider";
import type { TaskCustomFieldValue } from "@/features/custom-fields/model/types";

import { invalidateTaskCustomFieldValues } from "@/features/custom-fields/model/invalidate-custom-fields";
import { customFieldKeys } from "@/features/custom-fields/model/query-keys";

/**
 * The save of one Custom field value of a Task, as `useMutation` options.
 * A saved value goes into the Task's values at once, not only after their
 * refetch: the field drops its draft when the save resolves, and the Task
 * type change check must not read the old value in between (TASK-334).
 */
export function taskCustomFieldValueUpsert(
    queryClient: QueryClient,
    provider: Pick<CustomFieldsProvider, "upsertTaskCustomFieldValue">,
    taskId: string
) {
    return {
        mutationFn: ({ fieldId, value }: { fieldId: string; value: string }) =>
            provider.upsertTaskCustomFieldValue(taskId, fieldId, value),
        onSuccess: (
            _data: void,
            { fieldId, value }: { fieldId: string; value: string }
        ) => {
            queryClient.setQueryData<TaskCustomFieldValue[]>(
                customFieldKeys.taskValues(taskId),
                (rows) => {
                    if (!rows) return rows;
                    const saved = { fieldId, taskId, value };
                    return rows.some((row) => row.fieldId === fieldId)
                        ? rows.map((row) =>
                              row.fieldId === fieldId ? saved : row
                          )
                        : [...rows, saved];
                }
            );
            invalidateTaskCustomFieldValues(queryClient, taskId);
        },
    };
}
