/**
 * Pinned pickers of the List (Assignee, column, Task type, Priority,
 * Labels): always on screen, each one a shortcut for an `is` condition on
 * its field. They hold no state of their own: a picker reads and writes the
 * field's first `is` condition in the List query, so the URL, Saved filters
 * and the condition chips see a plain condition. That condition's chip is
 * not shown beside its picker; every other condition on the field (`is not`,
 * empty, a second `is`) stays a chip.
 */
import type { TFunction } from "i18next";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import {
    type ListCondition,
    type ListField,
    type RemovedReference,
} from "@/features/list";

import {
    listConditionFieldName,
    listValueLabel,
} from "./describe-list-condition";

type PinnedField = Extract<
    ListField,
    "assignee" | "column" | "label" | "priority" | "type"
>;

/** The pinned pickers, in the order the List shows them. */
export const PINNED_FIELDS: readonly PinnedField[] = [
    "assignee",
    "column",
    "type",
    "priority",
    "label",
];

/**
 * The conditions once the picker on `field` holds `values`: its condition
 * added (a new history entry, as Add condition does), changed in place, or
 * removed when nothing is ticked (a new history entry, as a chip's cross).
 */
export function pickPinnedValues(
    conditions: readonly ListCondition[],
    field: PinnedField,
    values: string[]
): { conditions: ListCondition[]; history: "push" | "replace" } {
    const at = pinnedConditionIndex(conditions, field);
    if (at === undefined) {
        return values.length === 0
            ? { conditions: [...conditions], history: "replace" }
            : {
                  conditions: [...conditions, { field, op: "is", values }],
                  history: "push",
              };
    }
    if (values.length === 0) {
        return {
            conditions: conditions.filter((_, index) => index !== at),
            history: "push",
        };
    }
    return {
        conditions: conditions.map((condition, index) =>
            index === at ? { ...condition, values } : condition
        ),
        history: "replace",
    };
}

/**
 * Conditions whose chip the chip row leaves out: each picker's own, unless
 * it names something gone — then its chip stays, struck, as on any other.
 */
export function pinnedChipIndexes(
    conditions: readonly ListCondition[],
    removed: ReadonlyArray<RemovedReference | undefined>
): ReadonlySet<number> {
    const indexes = new Set<number>();
    for (const field of PINNED_FIELDS) {
        const at = pinnedConditionIndex(conditions, field);
        if (at !== undefined && removed[at] === undefined) indexes.add(at);
    }
    return indexes;
}

/** The condition the picker on `field` edits: the field's first `is` one. */
export function pinnedConditionIndex(
    conditions: readonly ListCondition[],
    field: PinnedField
): number | undefined {
    const at = conditions.findIndex(
        (condition) => condition.field === field && condition.op === "is"
    );
    return at === -1 ? undefined : at;
}

/** What the picker offers: on Assignee the viewer first, as Me. */
export function pinnedOptions(
    field: PinnedField,
    options: readonly ListValueOption[],
    me: undefined | { id: string; label: string }
): ListValueOption[] {
    if (field !== "assignee" || !me) return [...options];
    return [
        { label: me.label, value: me.id },
        ...options.filter((option) => option.value !== me.id),
    ];
}

/**
 * What a picker's trigger says: its field's name as Add condition and the
 * chips say it (one field, one name on screen), the labels of the values
 * it applies (from its choices, so the viewer reads as Me) and both as one
 * summary, as the field's chip would read.
 */
export function pinnedPickerText(
    field: PinnedField,
    applied: readonly string[],
    choices: readonly ListValueOption[],
    options: ListOptions,
    t: TFunction<"board">
): { labels: string[]; name: string; summary: string } {
    const name = listConditionFieldName({ field, op: "is" }, options, t);
    const labels = applied.map((value) =>
        listValueLabel(field, value, choices, options.load, t)
    );
    return {
        labels,
        name,
        summary:
            labels.length === 0
                ? name
                : t("list.chips.values", {
                      field: name,
                      values: labels.join(", "),
                  }),
    };
}
