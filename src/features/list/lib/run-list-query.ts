// Rule: this is the Guest Mode twin of `list_query_tasks`
// (supabase/migrations/20261211120000_list_query_tasks.sql). It reads the
// same compiled conditions (`toListRpcArguments`) and must answer the same
// way; a change to either side changes the other in the same commit. Only
// text search differs: Postgres stems words, this matches word prefixes
// (`word-forms.ts`).
// - A case added to the pgTAP test (supabase/tests/list_query_tasks_test.sql)
//   is added to `guest-list.seam.test.ts` in the same commit, on the same
//   fixture with the same expected titles, and the other way round.
// - Conditions arrive typed (`ListRpcCondition`); a switch over a field or a
//   column has no `default`, so a new one fails to compile here.
// - Texts are trimmed with `trimSpaces`, as SQL `btrim` trims them.
// - Comments (20261212120000_list_comment_search.sql): `commentPlainText`
//   reads a body as the RPC's `comment_hits` does, and `commentSnippet` is
//   the twin of `list_comment_snippet`; both count characters, not UTF-16
//   units, as Postgres does. A row's `commentMatch` is the snippet's Comment
//   (20261217120000_list_comment_hit_focus.sql): its id, author and date.
// - A row changed in a List cell is checked by `rowMatchesListQuery`, which
//   goes through the same `matchesCondition`: no second matcher.
// - The grouping (`p_where`, 20261218120000_list_query_where.sql) is read by
//   `matchesWhere` alone: conditions by index, the text where it stands, and
//   the text joined by AND when the grouping leaves it out. One that does not
//   name each condition once (`namesEachOnce`) is refused with the RPC's
//   22023 and message.
import { isTaskKey } from "@domain/task-key";

import type { ListPage, ListTask } from "@/features/list/model/types";

import {
    LIST_BACKLOG_SPRINT,
    LIST_UNASSIGNED,
    type ListColumn,
    type ListQuery,
    type ListRpcCondition,
    type ListWhere,
    namesEachOnce,
    toListRpcArguments,
    trimSpaces,
} from "@/features/list/lib/list-query";
import { wordFormHits } from "@/features/list/lib/word-forms";

/** A Comment as the List searches it; `text` from {@link commentPlainText}. */
export type ListSearchableComment = {
    /** Display name; absent when the author was deleted. */
    authorName?: string;
    createdAt: string;
    id: string;
    text: string;
};

/** A List row plus what only filtering reads: Description, Comments, Custom field values, Label names. */
export type ListSearchableTask = {
    /**
     * Custom fields whose `applies_to` holds the Task's type. A value of any
     * other field is hidden (CONTEXT.md, Custom field), so no condition sees it.
     */
    applicableFieldIds: ReadonlySet<string>;
    /** Comments, replies included, newest first. */
    comments: readonly ListSearchableComment[];
    /** Custom field id → value. */
    customValues: ReadonlyMap<string, string>;
    /** Description as plain text. */
    description: string;
    /** Label names, for sorting by Labels. */
    labelNames: string[];
    row: ListTask;
};

type RpcArguments = ReturnType<typeof toListRpcArguments>;

/** The RPC's refusal of a grouping that does not name each condition once. */
class ListWhereError extends Error {
    readonly code = "22023";

    constructor() {
        super("List where must name each condition once");
    }
}

const PRIORITY_RANK: Record<string, number> = {
    high: 3,
    low: 1,
    medium: 2,
    urgent: 4,
};

/** Characters of a Comment shown before its hit, and in the whole snippet. */
const SNIPPET_LEAD = 40;
const SNIPPET_LENGTH = 160;

/**
 * A Comment body as plain text: tags cut, the entities TipTap writes and
 * `&amp;` decoded, white space runs made one space — as the RPC reads it.
 */
export function commentPlainText(html: string): string {
    const decoded = html
        .replaceAll(/<[^>]*>/g, " ")
        .replaceAll("&nbsp;", " ")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&amp;", "&");
    return trimSpaces(decoded.replaceAll(/\s+/g, " "));
}

/**
 * Whether a List row still meets the query's conditions, read from the row
 * alone: after a cell edit, the List checks the row it changed here rather
 * than asking the server. The text and Custom field conditions are left out:
 * the row carries no Description, Comments or Custom field values, and a cell
 * edit cannot change them.
 */
export function rowMatchesListQuery(
    row: ListTask,
    query: ListQuery,
    today: string
): boolean {
    const task: ListSearchableTask = {
        applicableFieldIds: new Set(),
        comments: [],
        customValues: new Map(),
        description: "",
        labelNames: [],
        row,
    };
    const arguments_ = toListRpcArguments(query, today);
    // What the row cannot tell counts as met, so it is never marked wrongly.
    return matchesWhere(
        arguments_.p_where,
        arguments_.p_conditions.map(
            (condition) => () =>
                condition.field === "custom" ||
                matchesCondition(task, condition, today)
        ),
        () => true
    );
}

/** Filters, sorts and pages Tasks the way `list_query_tasks` does. */
export function runListQuery(
    tasks: readonly ListSearchableTask[],
    arguments_: RpcArguments,
    page: {
        commentTaskIds?: readonly string[];
        limit: number;
        offset: number;
    }
): ListPage {
    const conditions = arguments_.p_conditions;
    if (
        arguments_.p_where &&
        !namesEachOnce(arguments_.p_where, conditions.length)
    ) {
        throw new ListWhereError();
    }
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
    const searchComments = arguments_.p_search_comments && text !== "";
    // A next page trusts the first page's list and reads no Comment to match.
    const givenHits = page.commentTaskIds
        ? new Set(page.commentTaskIds)
        : undefined;
    const foundByComment = (task: ListSearchableTask): boolean =>
        searchComments &&
        (givenHits
            ? givenHits.has(task.row.id)
            : newestCommentHit(task, text) !== undefined);

    const matched = tasks.filter(
        (task) =>
            (task.row.archivedAt === undefined || includeArchived) &&
            (task.row.type !== "epic" || showEpics) &&
            matchesWhere(
                arguments_.p_where,
                conditions.map(
                    (condition) => () =>
                        matchesCondition(task, condition, arguments_.p_today)
                ),
                () => !text || matchesText(task, text) || foundByComment(task)
            )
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
    const rows = sorted.slice(offset, offset + limit);
    // As the RPC's comment_task_ids: on a page with rows that searched.
    const commentTaskIds =
        searchComments && !givenHits && rows.length > 0
            ? matched
                  .filter((task) => newestCommentHit(task, text) !== undefined)
                  .map((task) => task.row.id)
                  .toSorted()
            : undefined;
    return {
        commentTaskIds,
        tasks: rows.map((task) => {
            const hit = searchComments
                ? newestCommentHit(task, text)
                : undefined;
            const snippet = hit
                ? commentSnippet(hit.comment.text, hit.at)
                : undefined;
            return hit && snippet
                ? {
                      ...task.row,
                      commentMatch: {
                          authorName: hit.comment.authorName,
                          createdAt: hit.comment.createdAt,
                          id: hit.comment.id,
                          snippet,
                      },
                  }
                : task.row;
        }),
        total: matched.length,
    };
}

/** Characters (code points) in `text`, as Postgres counts them; not UTF-16 units. */
function characterCount(text: string): number {
    return [...text].length;
}

/**
 * About {@link SNIPPET_LENGTH} characters of `text` around the character at
 * `hit`, cut at words, with "…" where text was cut. Twin of the SQL
 * `list_comment_snippet` (which counts `hit` from 1).
 */
function commentSnippet(text: string, hit: number): string | undefined {
    const chars = [...text];
    if (chars.length === 0) return undefined;
    const hitAt = Math.min(Math.max(hit, 0), chars.length - 1);
    let start = Math.max(0, hitAt - SNIPPET_LEAD);

    // Start at a word: drop the word the window cut into.
    if (start > 0 && chars[start - 1] !== " ") {
        const space = chars.slice(start, hitAt).indexOf(" ");
        if (space !== -1) start += space + 1;
    }

    let snippet = chars.slice(start, start + SNIPPET_LENGTH).join("");
    const cutEnd = start + SNIPPET_LENGTH < chars.length;

    // End at a word, unless that word reaches back into the hit.
    if (cutEnd) {
        const trimmed = snippet.replace(/ [^ ]*$/u, "");
        if (characterCount(trimmed) > hitAt - start + SNIPPET_LEAD) {
            snippet = trimmed;
        }
    }

    return `${start > 0 ? "…" : ""}${snippet}${cutEnd ? "…" : ""}`;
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

function hasTextItem(where: ListWhere): boolean {
    return where.items.some(
        (item) =>
            item === "text" || (typeof item === "object" && hasTextItem(item))
    );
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
            const id = task.row.assignee?.id;
            if (id === undefined && (op === "is" || op === "isNot")) {
                return values.includes(LIST_UNASSIGNED) === isOp;
            }
            return person(id);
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
 * Key, title and Description: the text, else a word form
 * ({@link wordFormHits}) of every query word. A key-shaped query (TASK-12)
 * finds the Task with that key and Tasks whose title or Description contain
 * it — no other key, no word forms.
 */
function matchesText(task: ListSearchableTask, text: string): boolean {
    const query = text.toLowerCase();
    if (isTaskKey(query)) {
        return (
            task.row.key.toLowerCase() === query ||
            task.row.title.toLowerCase().includes(query) ||
            task.description.toLowerCase().includes(query)
        );
    }
    const document =
        `${task.row.key} ${task.row.title} ${task.description}`.toLowerCase();
    if (document.includes(query)) return true;
    return wordFormHits(document, query).allFound;
}

/**
 * The conditions in their grouping, as the RPC compiles `p_where`: without
 * one, all of them and the text joined by AND; with one, the text where it
 * stands in it, else joined to it by AND.
 */
function matchesWhere(
    where: ListWhere | undefined,
    conditions: ReadonlyArray<() => boolean>,
    text: () => boolean
): boolean {
    if (!where) return conditions.every((meets) => meets()) && text();
    const group = (node: ListWhere): boolean => {
        const meets = (item: ListWhere["items"][number]): boolean => {
            if (item === "text") return text();
            if (typeof item === "object") return group(item);
            const condition = conditions[item];
            if (!condition) throw new ListWhereError();
            return condition();
        };
        return node.join === "and"
            ? node.items.every((item) => meets(item))
            : node.items.some((item) => meets(item));
    };
    return group(where) && (hasTextItem(where) || text());
}

/** The newest Comment holding the text, and where (in characters) it hits. */
function newestCommentHit(
    task: ListSearchableTask,
    text: string
): undefined | { at: number; comment: ListSearchableComment } {
    for (const comment of task.comments) {
        const at = textHit(comment.text, text);
        if (at !== undefined) return { at, comment };
    }
    return undefined;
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

/**
 * Where `query` hits `document`, in characters: the substring, else the
 * first word form found when every query word has one ({@link wordFormHits}).
 */
function textHit(document: string, query: string): number | undefined {
    const lowerDocument = document.toLowerCase();
    const at = lowerDocument.indexOf(query.toLowerCase());
    if (at !== -1) return characterCount(lowerDocument.slice(0, at));

    const hits = wordFormHits(document, query);
    const first = hits.words[0];
    return hits.allFound && first
        ? characterCount(lowerDocument.slice(0, first.from))
        : undefined;
}
