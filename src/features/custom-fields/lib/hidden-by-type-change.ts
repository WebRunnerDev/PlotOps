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
 * Filled: the text the field shows has any non-space text. That is its draft
 * (typed and not saved yet, or still saving) when it has one, else the saved
 * value: the saved one lags the field by a save. Description (system field,
 * value on the Task) is filled when its rich text has text or an image.
 */
export function filledFieldsHiddenByTypeChange({
    description,
    draftByFieldId,
    fields,
    from,
    to,
    valueByFieldId,
}: {
    /** The Task's Description as the editor shows it (the Description system field). */
    description: string;
    /** Text typed into a field and not saved yet; wins over its saved value. */
    draftByFieldId: ReadonlyMap<string, string>;
    fields: readonly ProjectCustomField[];
    from: CustomFieldTaskType;
    to: CustomFieldTaskType;
    valueByFieldId: ReadonlyMap<string, string>;
}): ProjectCustomField[] {
    const isFilled = (field: ProjectCustomField) =>
        isDescriptionCustomField(field)
            ? richTextToPlainText(description) !== ""
            : (
                  draftByFieldId.get(field.id) ??
                  valueByFieldId.get(field.id) ??
                  ""
              ).trim() !== "";

    return sortCustomFieldsByPosition(
        fields.filter(
            (field) =>
                field.appliesTo.includes(from) &&
                !field.appliesTo.includes(to) &&
                isFilled(field)
        )
    );
}
