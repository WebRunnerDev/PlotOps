import type {
    CustomFieldTaskType,
    ProjectCustomField,
} from "@/features/custom-fields/model/types";

import {
    isDescriptionCustomField,
    sortCustomFieldsByPosition,
} from "@/features/custom-fields/model/constants";
import { richTextToPlainText } from "@/shared/ui/rich-text-editor/content";

/**
 * Filled Custom fields a Task type change would hide: shown for `from`, not
 * for `to`, in Project Settings order. Values stay on the Task (CONTEXT.md,
 * Custom field), so the drawer warns before the change instead of clearing.
 *
 * Filled: a value with any non-space text. Description (system field, value
 * on the Task) is filled when its rich text has text or an image.
 */
export function filledFieldsHiddenByTypeChange({
    description,
    fields,
    from,
    to,
    valueByFieldId,
}: {
    /** The Task's Description, the value of the Description system field. */
    description: string;
    fields: readonly ProjectCustomField[];
    from: CustomFieldTaskType;
    to: CustomFieldTaskType;
    valueByFieldId: ReadonlyMap<string, string>;
}): ProjectCustomField[] {
    const isFilled = (field: ProjectCustomField) =>
        isDescriptionCustomField(field)
            ? richTextToPlainText(description) !== ""
            : (valueByFieldId.get(field.id) ?? "").trim() !== "";

    return sortCustomFieldsByPosition(
        fields.filter(
            (field) =>
                field.appliesTo.includes(from) &&
                !field.appliesTo.includes(to) &&
                isFilled(field)
        )
    );
}
