// Rule: this is the Guest Mode twin of `list_query_tasks`
// (supabase/migrations/20261211120000_list_query_tasks.sql). It reads the
// same compiled conditions (`toListRpcArguments`) and must answer the same
// way; a change to either side changes the other in the same commit. Only
// text search differs: Postgres stems words, this matches word prefixes.
import type { ListPage, ListTask } from "@/features/list/model/types";

import {
    LIST_BACKLOG_SPRINT,
    type toListRpcArguments,
} from "@/features/list/lib/list-query";

/** A List row plus what only filtering reads: Description, Custom field values, Label names. */
export type ListSearchableTask = {
    /** Custom field id → value. */
    customValues: ReadonlyMap<string, string>;
    /** Description as plain text. */
    description: string;
    /** Label names, for sorting by Labels. */
    labelNames: string[];
    row: ListTask;
};

type RpcArguments = ReturnType<typeof toListRpcArguments>;

type RpcCondition = Record<string, unknown> & { field?: unknown; op?: unknown };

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
    const conditions = arguments_.p_conditions as RpcCondition[];
    const includeArchived = conditions.some(
        (condition) => condition.field === "archived"
    );
    const showEpics = conditions.some(
        (condition) =>
            condition.field === "type" &&
            condition.op === "is" &&
            valuesOf(condition).includes("epic")
    );
    const text = arguments_.p_text?.trim() ?? "";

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
    sort: string,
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
    condition: RpcCondition,
    today: string
): boolean {
    const op = condition.op;
    const isOp = op === "is";
    const values = valuesOf(condition);
    const from =
        typeof condition.from === "string" ? condition.from : undefined;
    const to = typeof condition.to === "string" ? condition.to : undefined;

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
            return names.includes(normalizeName(task.row.columnName)) === isOp;
        }
        case "created": {
            return isWithinInstants(task.row.createdAt, from, to);
        }
        case "custom": {
            const value =
                typeof condition.field_id === "string"
                    ? task.customValues.get(condition.field_id)
                    : undefined;
            if (op === "contains") {
                const needle =
                    typeof condition.text === "string"
                        ? condition.text.trim().toLowerCase()
                        : "";
                return Boolean(value?.toLowerCase().includes(needle));
            }
            const filled = Boolean(value?.trim());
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
        default: {
            throw new Error(
                `Unknown List condition: ${String(condition.field)}`
            );
        }
    }
}

/**
 * Key, title and Description. Postgres matches Russian word forms by stem;
 * here each query word must start a word of the Task, after its last letters
 * are cut the way a stem drops endings («платежами» → «платеж»).
 */
function matchesText(task: ListSearchableTask, text: string): boolean {
    const query = text.toLowerCase();
    if (KEY_SHAPED.test(query)) {
        return task.row.key.toLowerCase() === query;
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
    return name.trim().toLowerCase();
}

function sortValue(
    task: ListSearchableTask,
    sort: string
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
            return task.row.columnName.toLowerCase();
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
        default: {
            throw new Error(`Unknown List sort: ${sort}`);
        }
    }
}

/** A word without the ending a stemmer would drop. */
function stemOf(word: string): string {
    if (word.length >= 7) return word.slice(0, -3);
    if (word.length >= 5) return word.slice(0, -1);
    return word;
}

function valuesOf(condition: RpcCondition): string[] {
    return Array.isArray(condition.values)
        ? condition.values.filter(
              (value): value is string => typeof value === "string"
          )
        : [];
}
