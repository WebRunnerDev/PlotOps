import { useTranslation } from "react-i18next";

import type { CustomFieldTaskType } from "@/features/custom-fields/model/types";

import { TASK_TYPES } from "@/entities/task";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";

/** The Task types a Custom field applies to; the last one stays ticked. */
export function AppliesToEditor({
    disabled,
    onToggle,
    selected,
}: {
    disabled?: boolean;
    onToggle: (type: CustomFieldTaskType) => void;
    selected: CustomFieldTaskType[];
}) {
    const { t } = useTranslation("board");

    return (
        <fieldset className="flex flex-col gap-2">
            <legend className="text-meta text-muted-foreground">
                {t("customFieldSettings.appliesTo")}
            </legend>
            <div className="flex flex-wrap gap-3">
                {TASK_TYPES.map((type) => {
                    const checked = selected.includes(type);
                    return (
                        <label
                            className="flex items-center gap-2 text-ui"
                            key={type}
                        >
                            <Checkbox
                                checked={checked}
                                disabled={
                                    disabled ||
                                    (checked && selected.length === 1)
                                }
                                onCheckedChange={() => onToggle(type)}
                            />
                            <span className="font-mono text-code">
                                {t(`customFieldSettings.types.${type}`)}
                            </span>
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}
