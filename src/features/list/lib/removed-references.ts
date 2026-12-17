/**
 * A List condition may name something that is gone: a deleted Label, Board,
 * Sprint or Custom field, a deleted or archived Epic, or a person no longer
 * in the Team (CONTEXT.md, Saved filter). Such a value is not applied: it is
 * struck through on its chip, and a condition left with no live value is not
 * applied at all. Other values of the same condition still apply.
 */
import {
    LIST_BACKLOG_SPRINT,
    LIST_UNASSIGNED,
    type ListCondition,
    type ListField,
    type ListQuery,
    mapListConditions,
} from "./list-query";

/** The ids that still exist, per field; `custom` holds Custom field ids. */
export type ListLiveReferences = Readonly<
    Record<ListReferenceField, ReadonlySet<string>>
>;

/** Fields whose values name a thing that can be deleted, archived or leave. */
export type ListReferenceField = Extract<
    ListField,
    "assignee" | "author" | "board" | "custom" | "epic" | "label" | "sprint"
>;

/** What of one condition is gone: some values, or the whole condition. */
export type RemovedReference = {
    values: string[];
    /** Nothing live is left: the condition is not applied. */
    whole: boolean;
};

const REFERENCE_FIELDS = new Set<ListField>([
    "assignee",
    "author",
    "board",
    "custom",
    "epic",
    "label",
    "sprint",
]);

/** Per condition (same index), what it names that is gone; `undefined` when nothing. */
export function findRemovedReferences(
    conditions: readonly ListCondition[],
    live: ListLiveReferences
): Array<RemovedReference | undefined> {
    return conditions.map((condition) => removedIn(condition, live));
}

/** Whether any condition names a thing that may be gone. */
export function hasListReferences(
    conditions: readonly ListCondition[]
): boolean {
    return conditions.some((condition) =>
        REFERENCE_FIELDS.has(condition.field)
    );
}

/**
 * The query as it applies: removed values and emptied conditions left out,
 * an emptied condition out of its OR group too.
 */
export function withoutRemovedReferences(
    query: ListQuery,
    live: ListLiveReferences
): ListQuery {
    return mapListConditions(query, (condition) => {
        if (!condition) return;
        const removed = removedIn(condition, live);
        if (!removed) return condition;
        if (removed.whole) return;
        return {
            ...condition,
            values: condition.values?.filter(
                (value) => !removed.values.includes(value)
            ),
        };
    });
}

function isReferenceField(field: ListField): field is ListReferenceField {
    return REFERENCE_FIELDS.has(field);
}

function removedIn(
    condition: ListCondition,
    live: ListLiveReferences
): RemovedReference | undefined {
    const { field } = condition;
    if (!isReferenceField(field)) return undefined;
    if (field === "custom") {
        const id = condition.fieldId;
        return id === undefined || live.custom.has(id)
            ? undefined
            : { values: [id], whole: true };
    }
    const values = condition.values ?? [];
    const removed = values.filter(
        (value) =>
            !live[field].has(value) &&
            !(field === "sprint" && value === LIST_BACKLOG_SPRINT) &&
            !(field === "assignee" && value === LIST_UNASSIGNED)
    );
    if (removed.length === 0) return undefined;
    return { values: removed, whole: removed.length === values.length };
}
