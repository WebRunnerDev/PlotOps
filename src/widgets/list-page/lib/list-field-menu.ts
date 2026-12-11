import type { ListCondition } from "@/features/list";

/** A group of the "Add condition" menu. */
export type ListFieldGroup =
    "dates" | "git" | "people" | "planning" | "where" | "work";

/** One entry of the "Add condition" menu and the condition it starts. */
export type ListFieldMenuEntry = {
    group: ListFieldGroup;
    /** Key under `list.fields`. */
    labelKey: string;
    start: ListCondition;
};

/**
 * The "Add condition" menu, by group. An entry whose start condition is
 * already complete (Done, Overdue, Only root Tasks…) applies at once; the
 * others open their editor first.
 */
export const LIST_FIELD_MENU: readonly ListFieldMenuEntry[] = [
    {
        group: "where",
        labelKey: "board",
        start: { field: "board", op: "is", values: [] },
    },
    {
        group: "where",
        labelKey: "column",
        start: { field: "column", op: "is", values: [] },
    },
    { group: "where", labelKey: "done", start: { field: "done", op: "is" } },
    {
        group: "where",
        labelKey: "archived",
        start: { field: "archived", op: "include" },
    },
    {
        group: "work",
        labelKey: "type",
        start: { field: "type", op: "is", values: [] },
    },
    {
        group: "work",
        labelKey: "priority",
        start: { field: "priority", op: "is", values: [] },
    },
    {
        group: "work",
        labelKey: "label",
        start: { field: "label", op: "is", values: [] },
    },
    {
        group: "work",
        labelKey: "epic",
        start: { field: "epic", op: "is", values: [] },
    },
    {
        group: "work",
        labelKey: "parent",
        start: { field: "parent", op: "is", values: [] },
    },
    {
        group: "work",
        labelKey: "root",
        start: { field: "parent", op: "isEmpty" },
    },
    {
        group: "people",
        labelKey: "assignee",
        start: { field: "assignee", op: "is", values: [] },
    },
    {
        group: "people",
        labelKey: "author",
        start: { field: "author", op: "is", values: [] },
    },
    {
        group: "planning",
        labelKey: "sprint",
        start: { field: "sprint", op: "is", values: [] },
    },
    {
        group: "planning",
        labelKey: "estimate",
        start: { field: "estimate", op: "between" },
    },
    {
        group: "dates",
        labelKey: "deadline",
        start: { field: "deadline", op: "between" },
    },
    {
        group: "dates",
        labelKey: "overdue",
        start: { field: "deadline", op: "overdue" },
    },
    {
        group: "dates",
        labelKey: "created",
        start: { field: "created", op: "between" },
    },
    {
        group: "dates",
        labelKey: "updated",
        start: { field: "updated", op: "between" },
    },
    {
        group: "git",
        labelKey: "blocked",
        start: { field: "blocked", op: "is" },
    },
    { group: "git", labelKey: "hasPr", start: { field: "hasPr", op: "is" } },
    {
        group: "git",
        labelKey: "prMerged",
        start: { field: "prMerged", op: "is" },
    },
];

export const LIST_FIELD_GROUPS: readonly ListFieldGroup[] = [
    "where",
    "work",
    "people",
    "planning",
    "dates",
    "git",
];
