// Rule: this is the Guest Mode twin of `list_query_tasks`
// (supabase/migrations/20261211120000_list_query_tasks.sql). It reads the
// same compiled conditions (`toListRpcArguments`) and must answer the same
// way; a change to either side changes the other in the same commit. Only
// text search differs: Postgres stems words, this matches word prefixes.
// - A case added to the pgTAP test (supabase/tests/list_query_tasks_test.sql)
//   is added to `guest-list.seam.test.ts` in the same commit, on the same
//   fixture with the same expected titles, and the other way round.
// - Conditions arrive typed (`ListRpcCondition`); a switch over a field or a
//   column has no `default`, so a new one fails to compile here.
// - Texts are trimmed with `trimSpaces`, as SQL `btrim` trims them.
import type { ListPage, ListTask } from "@/features/list/model/types";

import {
    LIST_BACKLOG_SPRINT,
    type ListColumn,
    type ListRpcCondition,
    type toListRpcArguments,
    trimSpaces,
} from "@/features/list/lib/list-query";

/** A List row plus what only filtering reads: Description, Custom field values, Label names. */
export type ListSearchableTask = {
    /**
     * Custom fields whose `applies_to` holds the Task's type. A value of any
     * other field is hidden (CONTEXT.md, Custom field), so no condition sees it.
     */
    applicableFieldIds: ReadonlySet<string>;
    /** Custom field id → value. */
    customValues: ReadonlyMap<string, string>;
    /** Description as plain text. */
    description: string;
    /** Label names, for sorting by Labels. */
    labelNames: string[];
    row: ListTask;
};

type RpcArguments = ReturnType<typeof toListRpcArguments>;

const PRIORITY_RANK: Record<string, number> = {
    high: 3,
    low: 1,
    medium: 2,
    urgent: 4,
};

const KEY_SHAPED = /^[a-z]+-\d+$/i;

/** Filters, sorts and pages Tasks the way `list_query_tasks` does. */
export function runListQuery(
    tasks: readonly ListSearchableTask[],
    arguments_: RpcArguments,
    page: { limit: number; offset: number }
): ListPage {
    const conditions = arguments_.p_conditions;
    const includeArchived = conditions.some(
        (condition) => condition.field === "archived"
    );
    const showEpics = conditions.some(
        (condition) =>
            condition.field === "type" &&
            condition.op === "is" &&
            (condition.values ?? []).includes("epic")
    );
    const text = trimSpaces(arguments_.p_text ?? "");

    const matched = tasks.filter(
        (task) =>
            (task.row.archivedAt === undefined || includeArchived) &&
            (task.row.type !== "epic" || showEpics) &&
            conditions.every((condition) =>
                matchesCondition(task, condition, arguments_.p_today)
            ) &&
            (!text || matchesText(task, text))
    );

    const sorted = matched.toSorted((left, right) => {
        const bySort = compareBySort(
            left,
            right,
            arguments_.p_sort,
            arguments_.p_descending
        );
        if (bySort !== 0) return bySort;
        const byCreated =
            Date.parse(right.row.createdAt) - Date.parse(left.row.createdAt);
        return byCreated === 0
            ? left.row.id.localeCompare(right.row.id)
            : byCreated;
    });

    const limit = Math.min(200, Math.max(1, page.limit));
    const offset = Math.max(0, page.offset);
    return {
        tasks: sorted.slice(offset, offset + limit).map((task) => task.row),
        total: matched.length,
    };
}

/** Same order as SQL: a value sorts by direction, an absent one always last. */
function compareBySort(
    left: ListSearchableTask,
    right: ListSearchableTask,
    sort: ListColumn,
    descending: boolean
): number {
    const leftValue = sortValue(left, sort);
    const rightValue = sortValue(right, sort);
    if (leftValue === undefined && rightValue === undefined) return 0;
    if (leftValue === undefined) return 1;
    if (rightValue === undefined) return -1;
    const order =
        typeof leftValue === "number" && typeof rightValue === "number"
            ? leftValue - rightValue
            : String(leftValue).localeCompare(String(rightValue));
    return descending ? -order : order;
}

/** `from` included, `to` excluded — the RPC's created / updated range. */
function isWithinInstants(
    value: string,
    from: string | undefined,
    to: string | undefined
): boolean {
    const time = Date.parse(value);
    return (
        (from === undefined || time >= Date.parse(from)) &&
        (to === undefined || time < Date.parse(to))
    );
}

function keyNumber(key: string | undefined): number | undefined {
    if (!key) return undefined;
    const digits = key.split("-")[1]?.replaceAll(/\D/g, "");
    return digits ? Number(digits) : undefined;
}

function matchesCondition(
    task: ListSearchableTask,
    condition: ListRpcCondition,
    today: string
): boolean {
    const { from, op, to } = condition;
    const isOp = op === "is";
    const values = condition.values ?? [];

    const person = (id: string | undefined) => {
        if (op === "isEmpty") return id === undefined;
        if (op === "isNotEmpty") return id !== undefined;
        return (id !== undefined && values.includes(id)) === isOp;
    };

    switch (condition.field) {
        case "archived": {
            return true;
        }
        case "assignee": {
            return person(task.row.assignee?.id);
        }
        case "author": {
            return person(task.row.author?.id);
        }
        case "blocked": {
            return task.row.hasOpenBlocker === isOp;
        }
        case "board": {
            return values.includes(task.row.boardId) === isOp;
        }
        case "column": {
            const names = values.map((value) => normalizeName(value));
            const name = task.row.columnName;
            return (
                (name !== undefined && names.includes(normalizeName(name))) ===
                isOp
            );
        }
        case "created": {
            return isWithinInstants(task.row.createdAt, from, to);
        }
        case "custom": {
            const fieldId = condition.field_id ?? "";
            if (!task.applicableFieldIds.has(fieldId)) return false;
            const value = task.customValues.get(fieldId);
            if (op === "contains") {
                const needle = trimSpaces(condition.text ?? "").toLowerCase();
                return Boolean(value?.toLowerCase().includes(needle));
            }
            const filled = Boolean(trimSpaces(value ?? ""));
            return filled === (op === "isNotEmpty");
        }
        case "deadline": {
            if (op === "isEmpty") return task.row.deadline === undefined;
            if (op === "isNotEmpty") return task.row.deadline !== undefined;
            if (task.row.deadline === undefined) return false;
            if (op === "overdue")
                return task.row.deadline < today && !task.row.isDone;
            return (
                (!from || task.row.deadline >= from) &&
                (!to || task.row.deadline <= to)
            );
        }
        case "done": {
            return task.row.isDone === isOp;
        }
        case "epic": {
            return person(task.row.epic?.id);
        }
        case "estimate": {
            if (op === "isEmpty") return task.row.estimate === undefined;
            if (op === "isNotEmpty") return task.row.estimate !== undefined;
            if (task.row.estimate === undefined) return false;
            return (
                (!from || task.row.estimate >= Number(from)) &&
                (!to || task.row.estimate <= Number(to))
            );
        }
        case "hasPr": {
            return task.row.hasPr === isOp;
        }
        case "label": {
            if (op === "isEmpty") return task.row.labelIds.length === 0;
            if (op === "isNotEmpty") return task.row.labelIds.length > 0;
            return task.row.labelIds.some((id) => values.includes(id)) === isOp;
        }
        case "parent": {
            return person(task.row.parentId);
        }
        case "priority": {
            return person(task.row.priority);
        }
        case "prMerged": {
            return task.row.prMerged === isOp;
        }
        case "sprint": {
            const inSprint =
                task.row.sprintId === undefined
                    ? values.includes(LIST_BACKLOG_SPRINT)
                    : values.includes(task.row.sprintId);
            return inSprint === isOp;
        }
        case "type": {
            return values.includes(task.row.type) === isOp;
        }
        case "updated": {
            return isWithinInstants(task.row.updatedAt, from, to);
        }
    }
}

/**
 * Key, title and Description. Postgres matches Russian word forms by stem;
 * here each query word must start a word of the Task, after its last letters
 * are cut the way a stem drops endings («платежами» → «платеж»). A key-shaped
 * query (TASK-12) finds the Task with that key and Tasks whose title or
 * Description contain it — no other key, no word forms.
 */
function matchesText(task: ListSearchableTask, text: string): boolean {
    const query = text.toLowerCase();
    if (KEY_SHAPED.test(query)) {
        return (
            task.row.key.toLowerCase() === query ||
            task.row.title.toLowerCase().includes(query) ||
            task.description.toLowerCase().includes(query)
        );
    }
    const document =
        `${task.row.key} ${task.row.title} ${task.description}`.toLowerCase();
    if (document.includes(query)) return true;

    const words = new Set(document.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    const queryWords = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (queryWords.length === 0) return false;
    return queryWords.every((word) => {
        const stem = stemOf(word);
        return [...words].some((candidate) => candidate.startsWith(stem));
    });
}

function normalizeName(name: string): string {
    return trimSpaces(name).toLowerCase();
}

function sortValue(
    task: ListSearchableTask,
    sort: ListColumn
): number | string | undefined {
    switch (sort) {
        case "assignee": {
            return task.row.assignee?.name.toLowerCase();
        }
        case "author": {
            return task.row.author?.name.toLowerCase();
        }
        case "board": {
            return task.row.boardName.toLowerCase();
        }
        case "created": {
            return Date.parse(task.row.createdAt);
        }
        case "deadline": {
            return task.row.deadline;
        }
        case "epic": {
            return task.row.epic?.title.toLowerCase();
        }
        case "estimate": {
            return task.row.estimate;
        }
        case "key": {
            const prefix = task.row.key.split("-")[0] ?? "";
            const number = keyNumber(task.row.key) ?? 0;
            return `${prefix}-${String(number).padStart(12, "0")}`;
        }
        case "labels": {
            return task.labelNames
                .map((name) => name.toLowerCase())
                .toSorted()[0];
        }
        case "parent": {
            return keyNumber(task.row.parentKey);
        }
        case "priority": {
            return task.row.priority
                ? PRIORITY_RANK[task.row.priority]
                : undefined;
        }
        case "sprint": {
            return task.row.sprintName?.toLowerCase();
        }
        case "status": {
            return task.row.columnName?.toLowerCase();
        }
        case "title": {
            return task.row.title.toLowerCase();
        }
        case "type": {
            return task.row.type;
        }
        case "updated": {
            return Date.parse(task.row.updatedAt);
        }
    }
}

/** A word without the ending a stemmer would drop. */
function stemOf(word: string): string {
    if (word.length >= 7) return word.slice(0, -3);
    if (word.length >= 5) return word.slice(0, -1);
    return word;
}
