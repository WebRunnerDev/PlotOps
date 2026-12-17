// Rule: the List names a condition's value through `listValueLabel` wherever
// it shows one (chips, pinned pickers), not with its own fallback chain
// (docs/review-patterns.md, "Duplicated code").
import type { TFunction } from "i18next";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import {
    LIST_FLAG_FIELDS,
    type ListCondition,
    type ListField,
} from "@/features/list";
import { formatDeadline } from "@/features/tasks";
import { appLocale } from "@/shared/lib/app-locale";

const FLAG_KEYS: Record<string, readonly [string, string]> = {
    blocked: ["list.chips.blocked", "list.chips.notBlocked"],
    done: ["list.chips.done", "list.chips.notDone"],
    hasPr: ["list.chips.hasPr", "list.chips.noPr"],
    prMerged: ["list.chips.prMerged", "list.chips.prNotMerged"],
};

/** The chip's text, e.g. «Priority: High, Urgent» or «Deadline: from 1 Dec». */
export function describeListCondition(
    condition: ListCondition,
    options: ListOptions,
    t: TFunction<"board">
): string {
    const field = listConditionFieldName(condition, options, t);
    const { op } = condition;

    if (condition.field === "archived") return t("list.chips.archived");
    if (condition.field === "parent" && op === "isEmpty") {
        return t("list.chips.root");
    }
    if (condition.field === "deadline" && op === "overdue") {
        return t("list.chips.overdue");
    }
    if (LIST_FLAG_FIELDS.has(condition.field)) {
        const [is, isNot] = FLAG_KEYS[condition.field] ?? ["", ""];
        return t(op === "is" ? is : isNot);
    }
    if (op === "isEmpty") return t("list.chips.empty", { field });
    if (op === "isNotEmpty") return t("list.chips.notEmpty", { field });
    if (op === "contains") {
        if (!condition.text?.trim()) {
            return t("list.chips.incomplete", { field });
        }
        return t("list.chips.contains", { field, text: condition.text });
    }
    if (op === "between") {
        const format = (value: string) =>
            condition.field === "estimate"
                ? value
                : formatDeadline(value, appLocale());
        const { from, to } = condition;
        if (from && to) {
            return t("list.chips.between", {
                field,
                from: format(from),
                to: format(to),
            });
        }
        if (from) return t("list.chips.from", { field, from: format(from) });
        if (to) return t("list.chips.to", { field, to: format(to) });
        return t("list.chips.incomplete", { field });
    }

    const values = condition.values ?? [];
    if (values.length === 0) return t("list.chips.incomplete", { field });
    const known = options.values[condition.field] ?? [];
    const labels = values.map((value) =>
        listValueLabel(condition.field, value, known, options.load, t)
    );
    return t(op === "is" ? "list.chips.values" : "list.chips.notValues", {
        field,
        values: labels.join(", "),
    });
}

/** A condition's field as the builder names it; a Custom field by its name. */
export function listConditionFieldName(
    condition: ListCondition,
    options: ListOptions,
    t: TFunction<"board">
): string {
    if (condition.field === "custom") {
        return (
            options.customFields.find((field) => field.id === condition.fieldId)
                ?.name ?? t("list.fields.custom")
        );
    }
    return t(`list.fields.${condition.field}`);
}

/**
 * A value as a chip or a pinned picker names it: its option's label among
 * `known`; a column by the name it holds; any other value no option has is
 * «Unknown» once the options are loaded, «…» while they load or failed.
 */
export function listValueLabel(
    field: ListField,
    value: string,
    known: readonly ListValueOption[],
    load: ListOptions["load"],
    t: TFunction<"board">
): string {
    return (
        known.find((option) => option.value === value)?.label ??
        (field === "column"
            ? value
            : load === "ready"
              ? t("list.unknown")
              : "…")
    );
}
