/**
 * The List query (CONTEXT.md, List): conditions, joined by AND unless a
 * grouping joins them by OR, a text (searched in Comments too when asked), a
 * sort and the table's columns — all held in the URL.
 *
 * This module is the one structure behind them: the condition builder (chips)
 * and the query language (`list-jql.ts`) edit it, the URL codec reads and
 * writes it, and `toListRpcArguments` hands it to `list_query_tasks`. The
 * fields and operators each condition may take mirror the RPC's checks
 * (`20261211120000_list_query_tasks.sql`); the grouping mirrors `p_where`
 * (`20261218120000_list_query_where.sql`).
 * - `where` is set only when the query holds an OR: conditions joined by AND
 *   alone are the flat list the chips show. Each condition index is in it
 *   once; the text at most once, and only while there is a text.
 * - A change that drops conditions goes through {@link mapListConditions},
 *   which drops them from the grouping too.
 * - Rule: a reader of a grouping looks a condition up by its index into a
 *   local and throws when it is missing, never `conditions[item]!`: that the
 *   index exists was checked in another module (`namesEachOnce`), and a `!`
 *   turns a broken grouping into a crash far from the cause. The same goes
 *   for any lookup (`map.get(id)!`, `list[index]!`) another module vouches for.
 */

/** Table columns the viewer can show; each one sorts the List. */
export type ListColumn =
    | "assignee"
    | "author"
    | "board"
    | "created"
    | "deadline"
    | "epic"
    | "estimate"
    | "key"
    | "labels"
    | "parent"
    | "priority"
    | "sprint"
    | "status"
    | "title"
    | "type"
    | "updated";

/**
 * One condition. Which keys it carries follows from `field` and `op`:
 * - `is` / `isNot` on a value field: `values` (ids, Priorities, Task types,
 *   column names; Sprint takes {@link LIST_BACKLOG_SPRINT} for the Backlog,
 *   Assignee {@link LIST_UNASSIGNED} for no Assignee);
 * - `is` / `isNot` on `done`, `blocked`, `hasPr`, `prMerged`: nothing;
 * - `between`: `from` and / or `to` — `YYYY-MM-DD` days for Deadline, created
 *   and updated (both ends included), whole numbers for Estimate;
 * - `custom`: `fieldId`, plus `text` for `contains`.
 */
export type ListCondition = {
    field: ListField;
    fieldId?: string;
    from?: string;
    op: ListOperator;
    text?: string;
    to?: string;
    values?: string[];
};

/** Fields a condition can filter on. */
export type ListField =
    | "archived"
    | "assignee"
    | "author"
    | "blocked"
    | "board"
    | "column"
    | "created"
    | "custom"
    | "deadline"
    | "done"
    | "epic"
    | "estimate"
    | "hasPr"
    | "label"
    | "parent"
    | "priority"
    | "prMerged"
    | "sprint"
    | "type"
    | "updated";

export type ListOperator =
    | "between"
    | "contains"
    | "include"
    | "is"
    | "isEmpty"
    | "isNot"
    | "isNotEmpty"
    | "overdue";

export type ListQuery = {
    columns: ListColumn[];
    /** The text is searched in Comments too, not only key, title and Description. */
    comments: boolean;
    conditions: ListCondition[];
    sort: ListSort;
    text: string;
    /**
     * How the conditions and the text join when an OR is among them; absent:
     * every condition and the text joined by AND.
     */
    where?: ListWhere;
};

/**
 * One condition as `list_query_tasks` reads it from `p_conditions`: the
 * Guest twin (`run-list-query.ts`) reads the same type, so a new field or
 * operator fails to compile there instead of throwing in Guest Mode.
 */
export type ListRpcCondition = {
    field: ListField;
    field_id?: string;
    from?: string;
    op: ListOperator;
    text?: string;
    to?: string;
    values?: string[];
};

/** The URL search params of the List page; absent = the default. */
export type ListSearch = {
    /** Conditions, `;`-separated; `-` = none. */
    c?: string;
    /** Visible columns, `,`-separated. */
    cols?: string;
    /** `1` = the text is searched in Comments too. */
    comments?: string;
    /** `field.asc` / `field.desc`. */
    sort?: string;
    text?: string;
    /** The grouping: `or(0,and(1,t))` — condition indexes in `c`, `t` the text. */
    w?: string;
};

export type ListSort = {
    direction: "asc" | "desc";
    field: ListColumn;
};

/** Conditions (by index), the text, and groups, joined by AND or OR. */
export type ListWhere = {
    items: ListWhereItem[];
    join: "and" | "or";
};

/** A condition's index in `conditions`, the text, or a group in brackets. */
export type ListWhereItem = "text" | ListWhere | number;

/**
 * Every key of {@link ListSearch}: what the List URL and a Saved filter's
 * stored query may hold (`saved_filter_query_is_valid` lists them in SQL).
 */
export const LIST_SEARCH_KEYS = [
    "c",
    "cols",
    "comments",
    "sort",
    "text",
    "w",
] as const satisfies ReadonlyArray<keyof ListSearch>;

/** Sprint value that stands for the Backlog (no Sprint). */
export const LIST_BACKLOG_SPRINT = "backlog";

/** Assignee value that stands for no Assignee. */
export const LIST_UNASSIGNED = "none";

/** Every column, in the order the column picker lists them. */
export const LIST_COLUMNS: readonly ListColumn[] = [
    "key",
    "title",
    "type",
    "status",
    "board",
    "priority",
    "assignee",
    "author",
    "deadline",
    "estimate",
    "parent",
    "epic",
    "sprint",
    "labels",
    "created",
    "updated",
];

/** Columns that are always shown: without them a row names no Task. */
export const LIST_FIXED_COLUMNS: readonly ListColumn[] = ["key", "title"];

const VALUE_FIELDS = new Set<ListField>([
    "assignee",
    "author",
    "board",
    "column",
    "epic",
    "label",
    "parent",
    "priority",
    "sprint",
    "type",
]);

/** Fields that are a yes / no: `is` and `isNot` carry no values. */
export const LIST_FLAG_FIELDS: ReadonlySet<ListField> = new Set<ListField>([
    "blocked",
    "done",
    "hasPr",
    "prMerged",
]);

/** Operators each field takes, in the order the builder offers them. */
export const LIST_OPERATORS: Readonly<
    Record<ListField, readonly ListOperator[]>
> = {
    archived: ["include"],
    assignee: ["is", "isNot", "isEmpty", "isNotEmpty"],
    author: ["is", "isNot", "isEmpty", "isNotEmpty"],
    blocked: ["is", "isNot"],
    board: ["is", "isNot"],
    column: ["is", "isNot"],
    created: ["between"],
    custom: ["contains", "isEmpty", "isNotEmpty"],
    deadline: ["between", "overdue", "isEmpty", "isNotEmpty"],
    done: ["is", "isNot"],
    epic: ["is", "isNot", "isEmpty", "isNotEmpty"],
    estimate: ["between", "isEmpty", "isNotEmpty"],
    hasPr: ["is", "isNot"],
    label: ["is", "isNot", "isEmpty", "isNotEmpty"],
    parent: ["is", "isNot", "isEmpty", "isNotEmpty"],
    priority: ["is", "isNot", "isEmpty", "isNotEmpty"],
    prMerged: ["is", "isNot"],
    sprint: ["is", "isNot"],
    type: ["is", "isNot"],
    updated: ["between"],
};

/** All Tasks not in Done, newest first. */
export const DEFAULT_LIST_QUERY: ListQuery = {
    columns: [
        "key",
        "title",
        "status",
        "assignee",
        "priority",
        "deadline",
        "parent",
        "board",
    ],
    comments: false,
    conditions: [{ field: "done", op: "isNot" }],
    sort: { direction: "desc", field: "created" },
    text: "",
};

/** Items fetched per page. */
export const LIST_PAGE_SIZE = 50;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHOLE_NUMBER = /^\d{1,4}$/;
const NO_CONDITIONS = "-";
const COMMENTS_ON = "1";
const CONDITION_SEPARATOR = ";";
const WHERE_TEXT = "t";
/** Deepest grouping the URL is read with, as the RPC's limit. */
const WHERE_MAX_DEPTH = 16;

/** The conditions as the URL's `c` writes them; `-` for none. */
export function encodeListConditions(conditions: ListCondition[]): string {
    return conditions.length === 0
        ? NO_CONDITIONS
        : conditions
              .map((condition) => encodeCondition(condition))
              .join(CONDITION_SEPARATOR);
}

/** Whether a condition carries what its field and operator need. */
export function isCompleteListCondition(condition: ListCondition): boolean {
    const { field, op } = condition;
    if (!isListField(field) || !LIST_OPERATORS[field].includes(op)) {
        return false;
    }

    if (field === "custom") {
        if (!condition.fieldId) return false;
        return op !== "contains" || Boolean(trimSpaces(condition.text ?? ""));
    }
    if (op === "between") {
        const bound = field === "estimate" ? WHOLE_NUMBER : ISO_DAY;
        const { from, to } = condition;
        if (from === undefined && to === undefined) return false;
        return [from, to].every(
            (value) => value === undefined || bound.test(value)
        );
    }
    if ((op === "is" || op === "isNot") && VALUE_FIELDS.has(field)) {
        return (condition.values?.length ?? 0) > 0;
    }
    return true;
}

/**
 * What decides the List's results: the query as the URL writes it, without
 * the columns — showing or hiding one is no reason to fetch again — and
 * without the Comments flag while there is no text for it to search.
 */
export function listResultsKey(query: ListQuery): ListSearch {
    return toListSearch({
        ...query,
        columns: DEFAULT_LIST_QUERY.columns,
        comments: query.comments && trimSpaces(query.text) !== "",
    });
}

/**
 * The query with each condition replaced by what `change` returns for it, or
 * dropped when it returns `undefined`; the grouping drops it too, and reads
 * as none once no OR is left in it.
 */
export function mapListConditions(
    query: Omit<ListQuery, "conditions"> & {
        conditions: ReadonlyArray<ListCondition | undefined>;
    },
    change: (
        condition: ListCondition | undefined,
        index: number
    ) => ListCondition | undefined
): ListQuery {
    const kept: ListCondition[] = [];
    const moved = new Map<number, number>();
    for (const [index, condition] of query.conditions.entries()) {
        const next = change(condition, index);
        if (next === undefined) continue;
        moved.set(index, kept.length);
        kept.push(next);
    }
    const hasText = trimSpaces(query.text) !== "";
    const where = query.where
        ? normalizeListWhere(
              remapWhere(query.where, (item) =>
                  item === "text"
                      ? hasText
                          ? item
                          : undefined
                      : moved.get(item)
              )
          )
        : undefined;
    const next: ListQuery = {
        columns: query.columns,
        comments: query.comments,
        conditions: kept,
        sort: query.sort,
        text: query.text,
    };
    return where ? { ...next, where } : next;
}

/**
 * Each condition index below `count` once, the text at most once: the
 * grouping `list_query_tasks` takes, else refuses (22023).
 */
export function namesEachOnce(where: ListWhere, count: number): boolean {
    const indexes: number[] = [];
    let texts = 0;
    const visit = (group: ListWhere) => {
        for (const item of group.items) {
            if (item === "text") texts += 1;
            else if (typeof item === "number") indexes.push(item);
            else visit(item);
        }
    };
    visit(where);
    const sorted = indexes.toSorted((left, right) => left - right);
    return (
        sorted.length === count &&
        sorted.every((index, at) => index === at) &&
        texts <= 1
    );
}

/**
 * Groups of one item become that item, a group inside a group of the same
 * join merges into it, and a grouping with no OR left is none.
 */
export function normalizeListWhere(
    where: ListWhere | undefined
): ListWhere | undefined {
    if (!where) return undefined;
    const flat = flattenGroup(where);
    if (flat === undefined || typeof flat !== "object") return undefined;
    return hasOr(flat) ? flat : undefined;
}

/** Reads the List query from the URL; anything it cannot read falls back. */
export function parseListSearch(search: ListSearch): ListQuery {
    const read =
        search.c === undefined
            ? DEFAULT_LIST_QUERY.conditions
            : parseConditions(search.c);
    const text = typeof search.text === "string" ? search.text : "";
    const query: ListQuery = {
        columns: parseColumns(search.cols),
        comments: search.comments === COMMENTS_ON,
        conditions: read.filter((condition) => condition !== undefined),
        sort: parseSort(search.sort),
        text,
    };
    const where =
        typeof search.w === "string" ? parseWhere(search.w) : undefined;
    if (!where || !namesEachOnce(where, read.length)) return query;
    // Indexes as `c` wrote them; a condition it could not read leaves.
    return mapListConditions(
        { ...query, conditions: read, where },
        (condition) => condition
    );
}

/**
 * The RPC arguments for a query. Created and updated days become the instants
 * that bound them in the viewer's time zone; `today` is the viewer's day
 * (`YYYY-MM-DD`), the one the results are cached under.
 */
export function toListRpcArguments(query: ListQuery, today: string) {
    return {
        p_conditions: query.conditions.map((condition) =>
            toRpcCondition(condition)
        ),
        p_descending: query.sort.direction === "desc",
        p_search_comments: query.comments,
        p_sort: query.sort.field,
        p_text: trimSpaces(query.text) || undefined,
        p_today: today,
        // A cleared text leaves the grouping, as the URL codec drops it.
        p_where: mapListConditions(query, (condition) => condition).where,
    };
}

/** Writes the List query to the URL, leaving out what equals the default. */
export function toListSearch(query: ListQuery): ListSearch {
    const search: ListSearch = {};

    const conditions = encodeListConditions(query.conditions);
    if (conditions !== encodeListConditions(DEFAULT_LIST_QUERY.conditions)) {
        search.c = conditions;
    }

    const text = query.text;
    if (text) search.text = text;
    if (query.comments) search.comments = COMMENTS_ON;

    const sort = `${query.sort.field}.${query.sort.direction}`;
    const defaultSort = `${DEFAULT_LIST_QUERY.sort.field}.${DEFAULT_LIST_QUERY.sort.direction}`;
    if (sort !== defaultSort) search.sort = sort;

    const columns = query.columns.join(",");
    if (columns !== DEFAULT_LIST_QUERY.columns.join(",")) search.cols = columns;

    if (query.where) search.w = encodeWhere(query.where);

    return search;
}

/**
 * Leading and trailing spaces cut, and only spaces, as SQL `btrim` cuts them:
 * the RPC and its Guest twin must trim a text alike.
 */
export function trimSpaces(text: string): string {
    return text.replaceAll(/^ +| +$/g, "");
}

/** `YYYY-MM-DD` of a local day, shifted by `days`, as the instant it starts. */
function dayStart(isoDay: string, days: number): string {
    const [year, month, day] = isoDay.split("-").map(Number);
    return new Date(year!, month! - 1, day! + days).toISOString();
}

function decodeCondition(encoded: string): ListCondition | undefined {
    const [field, op, ...rest] = encoded.split(":");
    if (!field || !op || !isListField(field)) return undefined;
    const condition = parseConditionParts(field, op as ListOperator, rest);
    return condition && isCompleteListCondition(condition)
        ? condition
        : undefined;
}

function decodePart(part: string): string | undefined {
    try {
        return decodeURIComponent(part);
    } catch {
        return undefined;
    }
}

function encodeCondition(condition: ListCondition): string {
    const head = `${condition.field}:${condition.op}`;
    if (condition.field === "custom") {
        const parts = [head, encodeURIComponent(condition.fieldId ?? "")];
        if (condition.op === "contains") {
            parts.push(encodeURIComponent(condition.text ?? ""));
        }
        return parts.join(":");
    }
    if (condition.op === "between") {
        return `${head}:${condition.from ?? ""}..${condition.to ?? ""}`;
    }
    if (condition.values) {
        return `${head}:${condition.values
            .map((value) => encodeURIComponent(value))
            .join(",")}`;
    }
    return head;
}

function encodeWhere(where: ListWhere): string {
    const items = where.items.map((item) =>
        item === "text"
            ? WHERE_TEXT
            : typeof item === "number"
              ? String(item)
              : encodeWhere(item)
    );
    return `${where.join}(${items.join(",")})`;
}

function flattenGroup(group: ListWhere): ListWhereItem | undefined {
    const items: ListWhereItem[] = [];
    for (const item of group.items) {
        const next = typeof item === "object" ? flattenGroup(item) : item;
        if (next === undefined) continue;
        if (typeof next === "object" && next.join === group.join) {
            items.push(...next.items);
        } else {
            items.push(next);
        }
    }
    if (items.length === 0) return undefined;
    if (items.length === 1) return items[0];
    return { items, join: group.join };
}

function hasOr(where: ListWhere): boolean {
    return (
        where.join === "or" ||
        where.items.some((item) => typeof item === "object" && hasOr(item))
    );
}

/**
 * An own key of {@link LIST_OPERATORS}: `in` would also take `constructor`,
 * `toString` or `__proto__` from a crafted URL.
 */
function isListField(field: string): field is ListField {
    return Object.hasOwn(LIST_OPERATORS, field);
}

function parseColumns(raw: string | undefined): ListColumn[] {
    if (typeof raw !== "string") return DEFAULT_LIST_QUERY.columns;
    const known = new Set<string>(LIST_COLUMNS);
    const picked = [
        ...new Set(raw.split(",").filter((column) => known.has(column))),
    ] as ListColumn[];
    if (picked.length === 0) return DEFAULT_LIST_QUERY.columns;
    const fixed = LIST_FIXED_COLUMNS.filter(
        (column) => !picked.includes(column)
    );
    return [...fixed, ...picked];
}

function parseConditionParts(
    field: ListField,
    op: ListOperator,
    rest: string[]
): ListCondition | undefined {
    if (field === "custom") {
        const [fieldId, text] = rest;
        const decodedId =
            fieldId === undefined ? undefined : decodePart(fieldId);
        if (!decodedId) return undefined;
        if (op !== "contains") return { field, fieldId: decodedId, op };
        const decodedText = text === undefined ? undefined : decodePart(text);
        return decodedText === undefined
            ? undefined
            : { field, fieldId: decodedId, op, text: decodedText };
    }
    if (op === "between") {
        const range = rest.join(":");
        const separator = range.indexOf("..");
        if (separator === -1) return undefined;
        const from = range.slice(0, separator);
        const to = range.slice(separator + 2);
        return {
            field,
            op,
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
        };
    }
    if ((op === "is" || op === "isNot") && VALUE_FIELDS.has(field)) {
        const values = rest
            .join(":")
            .split(",")
            .filter(Boolean)
            .map((value) => decodePart(value));
        if (values.includes(undefined)) return undefined;
        return { field, op, values: values as string[] };
    }
    if (rest.length > 0 && !LIST_FLAG_FIELDS.has(field)) return undefined;
    return { field, op };
}

/** Each condition `c` holds, `undefined` where it could not read one. */
function parseConditions(raw: string): Array<ListCondition | undefined> {
    if (raw === NO_CONDITIONS) return [];
    return raw
        .split(CONDITION_SEPARATOR)
        .map((encoded) => decodeCondition(encoded));
}

function parseSort(raw: string | undefined): ListSort {
    if (typeof raw !== "string") return DEFAULT_LIST_QUERY.sort;
    const [field, direction] = raw.split(".");
    if (
        !LIST_COLUMNS.includes(field as ListColumn) ||
        (direction !== "asc" && direction !== "desc")
    ) {
        return DEFAULT_LIST_QUERY.sort;
    }
    return { direction, field: field as ListColumn };
}

/** `or(0,and(1,t))`; `undefined` when it is not one. */
function parseWhere(raw: string): ListWhere | undefined {
    let at = 0;
    const group = (depth: number): ListWhere | undefined => {
        if (depth > WHERE_MAX_DEPTH) return undefined;
        const join = raw.startsWith("and(", at)
            ? "and"
            : raw.startsWith("or(", at)
              ? "or"
              : undefined;
        if (!join) return undefined;
        at += join.length + 1;
        const items: ListWhereItem[] = [];
        for (;;) {
            const item = whereItem(depth);
            if (item === undefined) return undefined;
            items.push(item);
            if (raw[at] === ",") {
                at += 1;
                continue;
            }
            if (raw[at] !== ")") return undefined;
            at += 1;
            return { items, join };
        }
    };
    const whereItem = (depth: number): ListWhereItem | undefined => {
        if (raw[at] === WHERE_TEXT) {
            at += 1;
            return "text";
        }
        const digits = /^\d{1,4}/.exec(raw.slice(at))?.[0];
        if (digits) {
            at += digits.length;
            return Number(digits);
        }
        return group(depth + 1);
    };
    const where = group(0);
    return where && at === raw.length ? where : undefined;
}

function remapWhere(
    where: ListWhere,
    item: (leaf: "text" | number) => "text" | number | undefined
): ListWhere {
    return {
        items: where.items.flatMap((child): ListWhereItem[] => {
            if (typeof child === "object") return [remapWhere(child, item)];
            const next = item(child);
            return next === undefined ? [] : [next];
        }),
        join: where.join,
    };
}

function toRpcCondition(condition: ListCondition): ListRpcCondition {
    const { field, from, op, to, values } = condition;
    if (field === "custom") {
        return {
            field,
            field_id: condition.fieldId,
            op,
            ...(op === "contains" ? { text: condition.text } : {}),
        };
    }
    if (op === "between" && (field === "created" || field === "updated")) {
        return {
            field,
            op,
            ...(from ? { from: dayStart(from, 0) } : {}),
            ...(to ? { to: dayStart(to, 1) } : {}),
        };
    }
    return {
        field,
        op,
        ...(from === undefined ? {} : { from }),
        ...(to === undefined ? {} : { to }),
        ...(values === undefined ? {} : { values }),
    };
}
