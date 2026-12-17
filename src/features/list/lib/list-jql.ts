/**
 * The List's query language (CONTEXT.md, List), in the style of Jira's JQL:
 * `assignee = me AND (priority in (high, urgent) OR text ~ "логин") ORDER BY
 * deadline ASC`. It reads into the same {@link ListQuery} the chips edit —
 * conditions, the text, the grouping by OR and the sort — and is printed back
 * from it, so the two views translate into each other.
 *
 * - Field keys are English in both UI languages and case-insensitive; a
 *   Custom field is named by its name (in quotes when it has spaces).
 * - Values are names (people, Boards, columns, Labels, Sprints), keys (Epic,
 *   Parent Task) or the fixed words (Priority, Task type); a quoted value is
 *   never a keyword, so a Label named "empty" is `label = "empty"`. A name
 *   several things share (two Boards' "Sprint 1") names all of them. A
 *   quoted id, and a quoted column name no Board has now, read as written:
 *   that is how the printer writes a value it knows no name for.
 * - Keywords: `me` (the viewer, saved as that person, as the pinned picker
 *   does), `empty` (no value; in an Assignee list, Unassigned), `backlog`
 *   (no Sprint), `true` / `false` (yes / no fields), `overdue`, `include`
 *   (`archived = include`).
 * - Day and Estimate comparisons become a condition's from / to, both ends
 *   included: `> 2026-12-01` is from 2026-12-02.
 * - One `text ~` per query. `archived = include` joins the rest by AND only:
 *   inside an OR it would let every Task through.
 * - Errors carry a code, the offset they start at and the words to show; the
 *   UI words them (`list.jql.errors.*`).
 */
import { TASK_PRIORITIES, TASK_TYPES } from "@/features/tasks";

import {
    DEFAULT_LIST_QUERY,
    LIST_BACKLOG_SPRINT,
    LIST_COLUMNS,
    LIST_UNASSIGNED,
    type ListColumn,
    type ListCondition,
    type ListField,
    type ListQuery,
    type ListSort,
    type ListWhere,
    type ListWhereItem,
    normalizeListWhere,
    trimSpaces,
} from "./list-query";

/** Why a query text does not parse, and where. */
export type ListJqlError = {
    /** Offset in the text where the error starts. */
    at: number;
    code: ListJqlErrorCode;
    /** Words for the message: `field`, `value`, `found`, `expected`… */
    params: Record<string, string>;
};

/** The names values resolve against: what the Project holds now. */
export type ListJqlNames = {
    boards: readonly ListJqlNamed[];
    /** Column names across Boards, one per name. */
    columns: readonly string[];
    customFields: readonly ListJqlNamed[];
    epics: readonly ListJqlKeyed[];
    labels: readonly ListJqlNamed[];
    /** The viewer: what `me` stands for. */
    meId: string | undefined;
    /** Tasks that have Subtasks. */
    parents: readonly ListJqlKeyed[];
    people: readonly ListJqlNamed[];
    sprints: readonly ListJqlNamed[];
};

/** What the query language parses into: the query without its view choices. */
export type ListJqlQuery = Pick<
    ListQuery,
    "conditions" | "sort" | "text" | "where"
>;

type FieldKind =
    | "archived"
    | "custom"
    | "date"
    | "deadline"
    | "estimate"
    | "flag"
    | "keyed"
    | "named"
    | "text"
    | "word";

/** A field as the language knows it. */
type FieldSpec = {
    /** `empty` and `is (not) empty` are allowed. */
    canBeEmpty: boolean;
    field: "text" | ListField;
    /** The key the printer writes. */
    key: string;
    kind: FieldKind;
};

type ListJqlErrorCode =
    | "archivedInOr"
    | "character"
    | "date"
    | "emptyText"
    | "end"
    | "flag"
    | "noEmpty"
    | "number"
    | "operator"
    | "sortField"
    | "twoTexts"
    | "unclosedQuote"
    | "unexpected"
    | "unknownField"
    | "unknownValue";

/** What the parser expected where it stopped; `list.jql.expected.*`. */
type ListJqlExpected =
    | "by"
    | "closeBracket"
    | "direction"
    | "field"
    | "join"
    | "list"
    | "listNext"
    | "operator"
    | "sortField"
    | "value";

type ListJqlKeyed = { id: string; key: string; title: string };

type ListJqlNamed = { id: string; name: string };

type ListJqlResult =
    { error: ListJqlError; ok: false } | { ok: true; query: ListJqlQuery };

/** One suggestion: what the list shows, and what replaces the typed start. */
type ListJqlSuggestion = { insert: string; label: string };

/** What to offer at the caret, and the range an accepted one replaces. */
type ListJqlSuggestions = {
    from: number;
    items: ListJqlSuggestion[];
    to: number;
};

type Operator =
    | "!="
    | "<"
    | "<="
    | "="
    | ">"
    | ">="
    | "in"
    | "is"
    | "isNot"
    | "notIn"
    | "~";

/** A printed clause; `pair` when it is two clauses joined by AND (a range). */
type Printed = { pair: boolean; text: string };

type Token = {
    from: number;
    kind: "comma" | "lparen" | "op" | "rparen" | "string" | "word";
    /** A string whose closing quote is missing (lenient tokens only). */
    open?: boolean;
    /** A string's text without quotes; otherwise as written. */
    text: string;
    to: number;
};

/** One clause's value as written: a word (maybe a keyword) or a quoted name. */
type Value = { at: number; quoted: boolean; text: string };

const FIELDS: readonly FieldSpec[] = [
    { canBeEmpty: true, field: "assignee", key: "assignee", kind: "named" },
    { canBeEmpty: true, field: "author", key: "author", kind: "named" },
    { canBeEmpty: false, field: "board", key: "board", kind: "named" },
    { canBeEmpty: false, field: "column", key: "column", kind: "named" },
    { canBeEmpty: false, field: "type", key: "type", kind: "word" },
    { canBeEmpty: true, field: "priority", key: "priority", kind: "word" },
    { canBeEmpty: true, field: "label", key: "label", kind: "named" },
    { canBeEmpty: true, field: "epic", key: "epic", kind: "keyed" },
    { canBeEmpty: true, field: "parent", key: "parent", kind: "keyed" },
    { canBeEmpty: false, field: "sprint", key: "sprint", kind: "named" },
    { canBeEmpty: true, field: "deadline", key: "deadline", kind: "deadline" },
    { canBeEmpty: false, field: "created", key: "created", kind: "date" },
    { canBeEmpty: false, field: "updated", key: "updated", kind: "date" },
    { canBeEmpty: true, field: "estimate", key: "estimate", kind: "estimate" },
    { canBeEmpty: false, field: "done", key: "done", kind: "flag" },
    { canBeEmpty: false, field: "blocked", key: "blocked", kind: "flag" },
    { canBeEmpty: false, field: "hasPr", key: "hasPr", kind: "flag" },
    { canBeEmpty: false, field: "prMerged", key: "prMerged", kind: "flag" },
    { canBeEmpty: false, field: "archived", key: "archived", kind: "archived" },
    { canBeEmpty: false, field: "text", key: "text", kind: "text" },
];

const FIELD_BY_KEY = new Map(
    FIELDS.map((spec) => [spec.key.toLowerCase(), spec])
);

const CUSTOM_FIELD: FieldSpec = {
    canBeEmpty: true,
    field: "custom",
    key: "",
    kind: "custom",
};

const COMPARISONS: readonly Operator[] = ["=", ">", ">=", "<", "<="];

/** Operators each kind takes, as the error lists them. */
const OPERATORS: Record<FieldKind, readonly Operator[]> = {
    archived: ["="],
    custom: ["~", "is", "isNot"],
    date: COMPARISONS,
    deadline: [...COMPARISONS, "is", "isNot"],
    estimate: [...COMPARISONS, "is", "isNot"],
    flag: ["=", "!="],
    keyed: ["=", "!=", "in", "notIn", "is", "isNot"],
    named: ["=", "!=", "in", "notIn", "is", "isNot"],
    text: ["~"],
    word: ["=", "!=", "in", "notIn", "is", "isNot"],
};

const OPERATOR_TEXT: Record<Operator, string> = {
    "!=": "!=",
    "<": "<",
    "<=": "<=",
    "=": "=",
    ">": ">",
    ">=": ">=",
    in: "in",
    is: "is",
    isNot: "is not",
    notIn: "not in",
    "~": "~",
};

/** `ORDER BY` names beyond the column keys. */
const SORT_ALIASES: Readonly<Record<string, ListColumn>> = {
    column: "status",
    label: "labels",
};

/** Most suggestions shown at once. */
const SUGGESTIONS_MAX = 50;

/** The ids of people, Boards, Labels, Sprints, Epics and Tasks. */
const ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHOLE_NUMBER = /^\d{1,4}$/;
const ESTIMATE_MAX = 9999;
/** `&` and `|` are no word: `&&` and `||` read as an error, not as a name. */
const WORD_CHAR = /[^\s()=!<>~,"'&|]/u;

/** Where the caret stands in the grammar, after the complete tokens. */
type SuggestionState = {
    depth: number;
    name:
        | "after"
        | "by"
        | "end"
        | "field"
        | "is"
        | "isNot"
        | "listNext"
        | "listOpen"
        | "listValue"
        | "notIn"
        | "op"
        | "sortDir"
        | "sortField"
        | "value";
    operator?: Operator;
    spec?: FieldSpec;
};

class JqlError extends Error {
    readonly at: number;
    readonly code: ListJqlErrorCode;
    readonly params: Record<string, string>;

    constructor(
        at: number,
        code: ListJqlErrorCode,
        parameters: Record<string, string>
    ) {
        super(code);
        this.at = at;
        this.code = code;
        this.params = parameters;
    }
}

/** Recursive descent over the tokens: OR of ANDs of clauses or brackets. */
class Parser {
    /** Where each `archived = include` clause starts, by condition index. */
    private readonly archivedAt = new Map<number, number>();
    private readonly conditions: ListCondition[] = [];
    private readonly names: ListJqlNames;
    private position = 0;
    private readonly source: string;
    private textClause: undefined | { at: number; text: string };
    private readonly tokens: Token[];

    constructor(source: string, names: ListJqlNames) {
        this.source = source;
        this.names = names;
        this.tokens = tokenize(source);
    }

    query(): ListJqlQuery {
        let tree: ListWhereItem | undefined;
        if (this.peek() && !isKeyword(this.peek(), "order")) {
            tree = this.orExpression();
        }
        const sort = this.orderBy();
        const extra = this.peek();
        if (extra) this.unexpected(extra, "join");

        const text = this.textClause?.text ?? "";
        const where = normalizeListWhere(
            typeof tree === "object" ? tree : undefined
        );
        this.checkArchived(where);
        return where
            ? { conditions: this.conditions, sort, text, where }
            : { conditions: this.conditions, sort, text };
    }

    private add(
        field: "text" | ListField,
        spec: FieldSpec & { fieldId?: string },
        rest: Omit<ListCondition, "field">
    ): number {
        this.conditions.push({
            field: field as ListField,
            ...(spec.fieldId ? { fieldId: spec.fieldId } : {}),
            ...rest,
        });
        return this.conditions.length - 1;
    }

    private andExpression(): ListWhereItem {
        const items = [this.unary()];
        while (isKeyword(this.peek(), "and")) {
            this.position += 1;
            items.push(this.unary());
        }
        return items.length === 1 ? items[0]! : { items, join: "and" };
    }

    private bound(
        spec: FieldSpec,
        operator: Operator,
        value: Value
    ): Omit<ListCondition, "field"> {
        if (spec.kind === "estimate") {
            if (!WHOLE_NUMBER.test(value.text)) {
                throw new JqlError(value.at, "number", { value: value.text });
            }
            const number = Number(value.text);
            const shifted =
                operator === ">"
                    ? number + 1
                    : operator === "<"
                      ? number - 1
                      : number;
            if (shifted < 0 || shifted > ESTIMATE_MAX) {
                throw new JqlError(value.at, "number", { value: value.text });
            }
            return rangeFor(operator, String(shifted));
        }
        if (!isRealDay(value.text)) {
            throw new JqlError(value.at, "date", { value: value.text });
        }
        const day =
            operator === ">"
                ? dayShift(value.text, 1)
                : operator === "<"
                  ? dayShift(value.text, -1)
                  : value.text;
        return rangeFor(operator, day);
    }

    /** `archived = include` must sit in the top-level AND. */
    private checkArchived(where: ListWhere | undefined) {
        if (!where) return;
        const topLevel = new Set(
            where.join === "and"
                ? where.items.filter((item) => typeof item === "number")
                : []
        );
        const at = this.conditions.findIndex(
            (condition, index) =>
                condition.field === "archived" && !topLevel.has(index)
        );
        if (at !== -1) {
            throw new JqlError(
                this.archivedAt.get(at) ?? 0,
                "archivedInOr",
                {}
            );
        }
    }

    private clause(): ListWhereItem {
        const fieldToken = this.next("field");
        const spec = this.fieldSpec(fieldToken);
        const operator = this.operator(spec, fieldToken);
        return this.clauseValue(spec, operator, fieldToken);
    }

    private clauseValue(
        spec: FieldSpec & { fieldId?: string },
        operator: Operator,
        fieldToken: Token
    ): ListWhereItem {
        const field = spec.field;
        if (field === "text") {
            const value = this.value();
            if (this.textClause) {
                throw new JqlError(fieldToken.from, "twoTexts", {});
            }
            if (!trimSpaces(value.text)) {
                throw new JqlError(value.at, "emptyText", {});
            }
            this.textClause = { at: fieldToken.from, text: value.text };
            return "text";
        }

        if (operator === "is" || operator === "isNot") {
            const empty = this.next("value");
            if (operator === "is" && isKeyword(empty, "not")) {
                return this.clauseValue(spec, "isNot", fieldToken);
            }
            if (!isKeyword(empty, "empty")) this.unexpected(empty, "value");
            return this.add(field, spec, {
                op: operator === "is" ? "isEmpty" : "isNotEmpty",
            });
        }

        if (spec.kind === "custom") {
            const value = this.value();
            if (!trimSpaces(value.text)) {
                throw new JqlError(value.at, "emptyText", {});
            }
            return this.add(field, spec, { op: "contains", text: value.text });
        }

        if (spec.kind === "flag") {
            const value = this.value();
            const word = value.quoted ? "" : value.text.toLowerCase();
            if (word !== "true" && word !== "false") {
                throw new JqlError(value.at, "flag", {
                    field: spec.key,
                    value: value.text,
                });
            }
            const yes = (word === "true") === (operator === "=");
            return this.add(field, spec, { op: yes ? "is" : "isNot" });
        }

        if (spec.kind === "archived") {
            const value = this.value();
            if (value.quoted || value.text.toLowerCase() !== "include") {
                this.unexpectedValue(value, "value");
            }
            this.archivedAt.set(this.conditions.length, fieldToken.from);
            return this.add(field, spec, { op: "include" });
        }

        if (
            spec.kind === "date" ||
            spec.kind === "deadline" ||
            spec.kind === "estimate"
        ) {
            const value = this.value();
            if (
                spec.kind === "deadline" &&
                operator === "=" &&
                !value.quoted &&
                value.text.toLowerCase() === "overdue"
            ) {
                return this.add(field, spec, { op: "overdue" });
            }
            if (
                this.isEmptyWord(value) &&
                spec.canBeEmpty &&
                operator === "="
            ) {
                return this.add(field, spec, { op: "isEmpty" });
            }
            return this.add(field, spec, this.bound(spec, operator, value));
        }

        // Value fields: = / != one value, in / not in a list.
        const values =
            operator === "in" || operator === "notIn"
                ? this.list()
                : [this.value()];
        const negative = operator === "!=" || operator === "notIn";
        if (values.length === 1 && this.isEmptyWord(values[0]!)) {
            if (!spec.canBeEmpty) {
                throw new JqlError(values[0]!.at, "noEmpty", {
                    field: spec.key,
                });
            }
            if (operator === "=" || operator === "!=") {
                return this.add(field, spec, {
                    op: negative ? "isNotEmpty" : "isEmpty",
                });
            }
        }
        const ids = [
            ...new Set(values.flatMap((value) => this.resolve(spec, value))),
        ];
        return this.add(field, spec, {
            op: negative ? "isNot" : "is",
            values: ids,
        });
    }

    private fieldSpec(token: Token): FieldSpec & { fieldId?: string } {
        if (token.kind === "word") {
            const spec = FIELD_BY_KEY.get(token.text.toLowerCase());
            if (spec) return spec;
        }
        if (token.kind === "word" || token.kind === "string") {
            const wanted = lower(token.text);
            const custom = this.names.customFields.find(
                (field) => lower(field.name) === wanted
            );
            if (custom) {
                return {
                    ...CUSTOM_FIELD,
                    fieldId: custom.id,
                    key: custom.name,
                };
            }
            throw new JqlError(token.from, "unknownField", {
                field: token.text,
            });
        }
        return this.unexpected(token, "field");
    }

    private isEmptyWord(value: Value): boolean {
        return !value.quoted && value.text.toLowerCase() === "empty";
    }

    /** `( value, value… )` */
    private list(): Value[] {
        const open = this.next("list");
        if (open.kind !== "lparen") this.unexpected(open, "list");
        const values = [this.value()];
        for (;;) {
            const next = this.next("listNext");
            if (next.kind === "rparen") return values;
            if (next.kind !== "comma") this.unexpected(next, "listNext");
            values.push(this.value());
        }
    }

    private next(expected: ListJqlExpected): Token {
        const token = this.tokens[this.position];
        if (!token) {
            throw new JqlError(this.source.length, "end", { expected });
        }
        this.position += 1;
        return token;
    }

    private operator(spec: FieldSpec, fieldToken: Token): Operator {
        const token = this.next("operator");
        let operator: Operator | undefined;
        if (token.kind === "op") operator = token.text as Operator;
        else if (isKeyword(token, "in")) operator = "in";
        else if (isKeyword(token, "is")) operator = "is";
        else if (isKeyword(token, "not")) {
            const next = this.next("operator");
            if (!isKeyword(next, "in")) this.unexpected(next, "operator");
            operator = "notIn";
        }
        if (!operator) return this.unexpected(token, "operator");
        const allowed = OPERATORS[spec.kind].filter(
            (item) => item !== "isNot" && (item !== "is" || spec.canBeEmpty)
        );
        if (!allowed.includes(operator)) {
            throw new JqlError(token.from, "operator", {
                allowed: allowed.map((item) => OPERATOR_TEXT[item]).join(", "),
                field: spec.kind === "custom" ? fieldToken.text : spec.key,
                operator: OPERATOR_TEXT[operator],
            });
        }
        return operator;
    }

    private orderBy(): ListSort {
        const order = this.peek();
        if (!order) return DEFAULT_LIST_QUERY.sort;
        if (!isKeyword(order, "order")) return this.unexpected(order, "join");
        this.position += 1;
        const by = this.next("by");
        if (!isKeyword(by, "by")) this.unexpected(by, "by");
        const fieldToken = this.next("sortField");
        const field = sortColumn(fieldToken.text);
        if (fieldToken.kind !== "word" || !field) {
            throw new JqlError(fieldToken.from, "sortField", {
                value: fieldToken.text,
            });
        }
        const direction = this.peek();
        if (isKeyword(direction, "asc") || isKeyword(direction, "desc")) {
            this.position += 1;
            return {
                direction:
                    direction!.text.toLowerCase() as ListSort["direction"],
                field,
            };
        }
        return { direction: "asc", field };
    }

    private orExpression(): ListWhereItem {
        const items = [this.andExpression()];
        while (isKeyword(this.peek(), "or")) {
            this.position += 1;
            items.push(this.andExpression());
        }
        return items.length === 1 ? items[0]! : { items, join: "or" };
    }

    private peek(): Token | undefined {
        return this.tokens[this.position];
    }

    /** The ids (or fixed values) a value names; throws when none. */
    private resolve(spec: FieldSpec, value: Value): string[] {
        const field = spec.field;
        const word = value.quoted ? undefined : value.text.toLowerCase();
        const wanted = lower(value.text);
        const unknown = () =>
            new JqlError(value.at, "unknownValue", {
                field: spec.key,
                value: value.text,
            });

        if (word === "empty") {
            if (field === "assignee") return [LIST_UNASSIGNED];
            throw new JqlError(value.at, "noEmpty", { field: spec.key });
        }
        if (word === "me" && (field === "assignee" || field === "author")) {
            if (!this.names.meId) throw unknown();
            return [this.names.meId];
        }
        if (word === "backlog" && field === "sprint") {
            return [LIST_BACKLOG_SPRINT];
        }

        const byName = (items: readonly ListJqlNamed[]) =>
            items
                .filter(
                    (item) =>
                        lower(item.name) === wanted || item.id === value.text
                )
                .map((item) => item.id);
        const byKey = (items: readonly ListJqlKeyed[]) =>
            items
                .filter(
                    (item) =>
                        item.key.toLowerCase() === wanted ||
                        lower(item.title) === wanted ||
                        item.id === value.text
                )
                .map((item) => item.id);

        let found: string[] = [];
        switch (field) {
            case "assignee":
            case "author": {
                found = byName(this.names.people);
                break;
            }
            case "board": {
                found = byName(this.names.boards);
                break;
            }
            case "column": {
                found = this.names.columns.filter(
                    (name) => lower(name) === wanted
                );
                break;
            }
            case "epic": {
                found = byKey(this.names.epics);
                break;
            }
            case "label": {
                found = byName(this.names.labels);
                break;
            }
            case "parent": {
                found = byKey(this.names.parents);
                break;
            }
            case "priority": {
                found = TASK_PRIORITIES.filter((item) => item === wanted);
                break;
            }
            case "sprint": {
                found = byName(this.names.sprints);
                break;
            }
            case "type": {
                found = TASK_TYPES.filter((item) => item === wanted);
                break;
            }
            default: {
                break;
            }
        }
        if (found.length > 0) return found;
        // What the printer writes for a value no name is known for: a column
        // name no Board has now, or an id.
        if (value.quoted && (field === "column" || ID.test(value.text))) {
            return [value.text];
        }
        throw unknown();
    }

    private unary(): ListWhereItem {
        if (this.peek()?.kind === "lparen") {
            this.position += 1;
            const inner = this.orExpression();
            const close = this.next("closeBracket");
            if (close.kind !== "rparen") this.unexpected(close, "closeBracket");
            return inner;
        }
        return this.clause();
    }

    private unexpected(token: Token, expected: ListJqlExpected): never {
        throw new JqlError(token.from, "unexpected", {
            expected,
            found: token.text,
        });
    }

    private unexpectedValue(value: Value, expected: ListJqlExpected): never {
        throw new JqlError(value.at, "unexpected", {
            expected,
            found: value.text,
        });
    }

    private value(): Value {
        const token = this.next("value");
        if (token.kind !== "word" && token.kind !== "string") {
            this.unexpected(token, "value");
        }
        return {
            at: token.from,
            quoted: token.kind === "string",
            text: token.text,
        };
    }
}

/** Reads a query text; names resolve against what the Project holds now. */
export function parseListJql(text: string, names: ListJqlNames): ListJqlResult {
    try {
        return { ok: true, query: new Parser(text, names).query() };
    } catch (error) {
        if (error instanceof JqlError) {
            return {
                error: { at: error.at, code: error.code, params: error.params },
                ok: false,
            };
        }
        throw error;
    }
}

/**
 * The query as text: the text first, then the conditions in their grouping,
 * then `ORDER BY`. It reads back as the same query: an id no name is known
 * for, or one whose name it shares with ids the condition does not hold,
 * prints as the id; a column name prints as stored, though no Board has it.
 */
export function printListJql(query: ListJqlQuery, names: ListJqlNames): string {
    const text = trimSpaces(query.text);
    const leaf = (item: "text" | number): Printed => {
        if (item === "text")
            return { pair: false, text: `text ~ ${quote(text)}` };
        const condition = query.conditions[item];
        if (!condition) {
            throw new RangeError(
                `List where names condition ${item}, which the query does not hold`
            );
        }
        return printCondition(condition, names);
    };
    const where: ListWhere = query.where ?? {
        items: [
            ...(text ? (["text"] as const) : []),
            ...query.conditions.map((_, index) => index),
        ],
        join: "and",
    };
    return withOrderBy(printGroup(where, leaf), query.sort);
}

/**
 * The text with its `ORDER BY` set to `sort`: what a click on a column header
 * writes into a text still being edited. Added at the end when there is none.
 */
export function replaceListJqlOrderBy(text: string, sort: ListSort): string {
    const tokens = tokenize(text, true);
    let depth = 0;
    for (const [index, token] of tokens.entries()) {
        if (token.kind === "lparen") depth += 1;
        if (token.kind === "rparen") depth -= 1;
        // `order` alone may be a value (`sprint = order`); only `order by`
        // starts the sort.
        if (
            depth <= 0 &&
            isKeyword(token, "order") &&
            isKeyword(tokens[index + 1], "by")
        ) {
            return withOrderBy(text.slice(0, token.from).trimEnd(), sort);
        }
    }
    return withOrderBy(text.trimEnd(), sort);
}

/**
 * What can come at `caret`: fields, operators, values, AND / OR / ORDER BY,
 * sort columns and directions — those holding the word typed so far.
 */
export function suggestListJql(
    text: string,
    caret: number,
    names: ListJqlNames
): ListJqlSuggestions {
    const tokens = tokenize(text.slice(0, caret), true);
    const last = tokens.at(-1);
    const partial =
        last &&
        last.to === caret &&
        (last.kind === "word" || (last.kind === "string" && last.open))
            ? last
            : undefined;
    const complete = partial ? tokens.slice(0, -1) : tokens;
    const from = partial?.from ?? caret;
    const state = suggestionState(complete, names);
    const typed = (partial?.text ?? "").toLowerCase();

    const candidates = state ? candidatesFor(state, names) : [];
    // A name is found by any part of it; a field or keyword by its start.
    const byAnyPart = state?.name === "value" || state?.name === "listValue";
    const matching = candidates.filter((item) =>
        byAnyPart
            ? item.label.toLowerCase().includes(typed)
            : item.label.toLowerCase().startsWith(typed)
    );
    const ranked = [
        ...matching.filter((item) =>
            item.label.toLowerCase().startsWith(typed)
        ),
        ...matching.filter(
            (item) => !item.label.toLowerCase().startsWith(typed)
        ),
    ].slice(0, SUGGESTIONS_MAX);
    const before = text[from - 1];
    const space = from > 0 && before !== undefined && !/[\s(]/u.test(before);
    return {
        from,
        items: ranked.map((item) => ({
            ...item,
            insert: space ? ` ${item.insert}` : item.insert,
        })),
        to: caret,
    };
}

function dayShift(isoDay: string, days: number): string {
    const [year, month, day] = isoDay.split("-").map(Number);
    return new Date(Date.UTC(year!, month! - 1, day! + days))
        .toISOString()
        .slice(0, 10);
}

function isKeyword(token: Token | undefined, keyword: string): boolean {
    return token?.kind === "word" && token.text.toLowerCase() === keyword;
}

function isRealDay(value: string): boolean {
    return ISO_DAY.test(value) && dayShift(value, 0) === value;
}

function lower(text: string): string {
    return trimSpaces(text).toLowerCase();
}

function nameOf(
    items: readonly ListJqlNamed[],
    id: string
): string | undefined {
    return items.find((item) => item.id === id)?.name;
}

function printCondition(
    condition: ListCondition,
    names: ListJqlNames
): Printed {
    const { field, op } = condition;
    const one = (text: string): Printed => ({ pair: false, text });
    if (field === "custom") {
        const name = quote(
            nameOf(names.customFields, condition.fieldId ?? "") ??
                condition.fieldId ??
                ""
        );
        if (op === "contains") {
            return one(`${name} ~ ${quote(condition.text ?? "")}`);
        }
        return one(`${name} ${op === "isEmpty" ? "IS EMPTY" : "IS NOT EMPTY"}`);
    }
    const key = FIELDS.find((spec) => spec.field === field)?.key ?? field;
    switch (op) {
        case "between": {
            const { from, to } = condition;
            if (from !== undefined && from === to)
                return one(`${key} = ${from}`);
            const parts = [
                ...(from === undefined ? [] : [`${key} >= ${from}`]),
                ...(to === undefined ? [] : [`${key} <= ${to}`]),
            ];
            return { pair: parts.length > 1, text: parts.join(" AND ") };
        }
        case "contains": {
            return one(`${key} ~ ${quote(condition.text ?? "")}`);
        }
        case "include": {
            return one(`${key} = include`);
        }
        case "is":
        case "isNot": {
            break;
        }
        case "isEmpty": {
            return one(`${key} IS EMPTY`);
        }
        case "isNotEmpty": {
            return one(`${key} IS NOT EMPTY`);
        }
        case "overdue": {
            return one(`${key} = overdue`);
        }
    }
    if (condition.values === undefined) {
        return one(`${key} = ${op === "is" ? "true" : "false"}`);
    }
    const ids = condition.values;
    const values = [
        ...new Set(ids.map((value) => printValue(field, value, ids, names))),
    ];
    // `= EMPTY` reads as "is empty"; Unassigned as a value stays a list.
    if (values.length === 1 && values[0] !== "EMPTY") {
        return one(`${key} ${op === "is" ? "=" : "!="} ${values[0]}`);
    }
    return one(
        `${key} ${op === "is" ? "IN" : "NOT IN"} (${values.join(", ")})`
    );
}

function printGroup(
    group: ListWhere,
    leaf: (item: "text" | number) => Printed
): string {
    const parts = group.items.map((item) => {
        if (typeof item === "object") {
            const inner = printGroup(item, leaf);
            return item.join === group.join ? inner : `(${inner})`;
        }
        const printed = leaf(item);
        return printed.pair && group.join === "or"
            ? `(${printed.text})`
            : printed.text;
    });
    return parts.join(group.join === "and" ? " AND " : " OR ");
}

/**
 * One value as text. A name reads back as every id that has it, so a name
 * several things share prints only when the condition holds all of them;
 * otherwise the id prints, which reads back as that id alone.
 */
function printValue(
    field: ListField,
    value: string,
    values: readonly string[],
    names: ListJqlNames
): string {
    const named = (items: readonly ListJqlNamed[]) => {
        const name = nameOf(items, value);
        if (name === undefined) return quote(value);
        const sharing = items.filter(
            (item) => lower(item.name) === lower(name)
        );
        return sharing.every((item) => values.includes(item.id))
            ? quote(name)
            : quote(value);
    };
    switch (field) {
        case "assignee":
        case "author": {
            if (value === LIST_UNASSIGNED && field === "assignee")
                return "EMPTY";
            if (value === names.meId) return "me";
            return named(names.people);
        }
        case "board": {
            return named(names.boards);
        }
        case "epic": {
            return (
                names.epics.find((epic) => epic.id === value)?.key ??
                quote(value)
            );
        }
        case "label": {
            return named(names.labels);
        }
        case "parent": {
            return (
                names.parents.find((task) => task.id === value)?.key ??
                quote(value)
            );
        }
        case "sprint": {
            if (value === LIST_BACKLOG_SPRINT) return "backlog";
            return named(names.sprints);
        }
        default: {
            return field === "column" ? quote(value) : value;
        }
    }
}

/** A name in double quotes, with its backslashes and quotes escaped. */
function quote(value: string): string {
    return `"${value.replaceAll("\\", "\\\\").replaceAll('"', String.raw`\"`)}"`;
}

function rangeFor(
    operator: Operator,
    bound: string
): Omit<ListCondition, "field"> {
    if (operator === ">" || operator === ">=") {
        return { from: bound, op: "between" };
    }
    if (operator === "<" || operator === "<=") {
        return { op: "between", to: bound };
    }
    return { from: bound, op: "between", to: bound };
}

function sortColumn(word: string): ListColumn | undefined {
    const key = word.toLowerCase();
    const alias = SORT_ALIASES[key];
    if (alias) return alias;
    return LIST_COLUMNS.find((column) => column === key);
}

/**
 * Splits a text into tokens. `lenient` (for suggestions) keeps an unclosed
 * quote as a string token instead of failing.
 */
function tokenize(text: string, lenient = false): Token[] {
    const tokens: Token[] = [];
    let at = 0;
    while (at < text.length) {
        const char = text[at]!;
        if (/\s/u.test(char)) {
            at += 1;
            continue;
        }
        if (char === "(" || char === ")" || char === ",") {
            tokens.push({
                from: at,
                kind:
                    char === "(" ? "lparen" : char === ")" ? "rparen" : "comma",
                text: char,
                to: at + 1,
            });
            at += 1;
            continue;
        }
        const two = text.slice(at, at + 2);
        if (two === "!=" || two === ">=" || two === "<=") {
            tokens.push({ from: at, kind: "op", text: two, to: at + 2 });
            at += 2;
            continue;
        }
        if (char === "=" || char === ">" || char === "<" || char === "~") {
            tokens.push({ from: at, kind: "op", text: char, to: at + 1 });
            at += 1;
            continue;
        }
        if (char === '"' || char === "'") {
            let value = "";
            let end = at + 1;
            let closed = false;
            while (end < text.length) {
                const next = text[end]!;
                if (next === "\\" && end + 1 < text.length) {
                    value += text[end + 1];
                    end += 2;
                    continue;
                }
                end += 1;
                if (next === char) {
                    closed = true;
                    break;
                }
                value += next;
            }
            if (!closed && !lenient) {
                throw new JqlError(at, "unclosedQuote", {});
            }
            tokens.push({
                from: at,
                kind: "string",
                ...(closed ? {} : { open: true }),
                text: value,
                to: end,
            });
            at = end;
            continue;
        }
        if (WORD_CHAR.test(char)) {
            let end = at;
            while (end < text.length && WORD_CHAR.test(text[end]!)) end += 1;
            tokens.push({
                from: at,
                kind: "word",
                text: text.slice(at, end),
                to: end,
            });
            at = end;
            continue;
        }
        if (lenient) break;
        throw new JqlError(at, "character", { found: char });
    }
    return tokens;
}

/** A query body followed by its `ORDER BY`; the `ORDER BY` alone without one. */
function withOrderBy(body: string, sort: ListSort): string {
    const order = `ORDER BY ${sort.field} ${sort.direction.toUpperCase()}`;
    return body ? `${body} ${order}` : order;
}

/** The operators as suggested, in the order the field takes them. */
const OPERATOR_INSERT: Record<Operator, string> = {
    "!=": "!= ",
    "<": "< ",
    "<=": "<= ",
    "=": "= ",
    ">": "> ",
    ">=": ">= ",
    in: "IN (",
    is: "IS EMPTY ",
    isNot: "IS NOT EMPTY ",
    notIn: "NOT IN (",
    "~": "~ ",
};

function candidatesFor(
    state: SuggestionState,
    names: ListJqlNames
): ListJqlSuggestion[] {
    switch (state.name) {
        case "after": {
            return [
                "AND ",
                "OR ",
                ...(state.depth === 0 ? ["ORDER BY "] : []),
            ].map((insert) => suggestion(insert));
        }
        case "field": {
            return [
                ...FIELDS.map((spec) => suggestion(`${spec.key} `)),
                ...names.customFields.map((field) =>
                    suggestion(`${quote(field.name)} `)
                ),
                ...(state.depth === 0 ? [suggestion("ORDER BY ")] : []),
            ];
        }
        case "is": {
            return ["EMPTY ", "NOT EMPTY "].map((insert) => suggestion(insert));
        }
        case "isNot": {
            return [suggestion("EMPTY ")];
        }
        case "listValue":
        case "value": {
            const inList = state.name === "listValue";
            return valueCandidates(state, names, inList).map((item) => ({
                insert: inList ? item.insert : `${item.insert} `,
                label: item.label,
            }));
        }
        case "op": {
            const spec = state.spec!;
            return OPERATORS[spec.kind]
                .filter(
                    (item) =>
                        (item !== "is" && item !== "isNot") || spec.canBeEmpty
                )
                .map((item) => suggestion(OPERATOR_INSERT[item]));
        }
        case "sortDir": {
            return ["ASC", "DESC"].map((insert) => suggestion(insert));
        }
        case "sortField": {
            return LIST_COLUMNS.map((column) => suggestion(`${column} `));
        }
        default: {
            return [];
        }
    }
}

function keyedSuggestions(items: readonly ListJqlKeyed[]): ListJqlSuggestion[] {
    return items.map((item) => ({
        insert: item.key,
        label: `${item.key} ${item.title}`,
    }));
}

function lookupField(token: Token, names: ListJqlNames): FieldSpec | undefined {
    if (token.kind === "word") {
        const spec = FIELD_BY_KEY.get(token.text.toLowerCase());
        if (spec) return spec;
    }
    if (token.kind !== "word" && token.kind !== "string") return undefined;
    const wanted = lower(token.text);
    return names.customFields.some((field) => lower(field.name) === wanted)
        ? CUSTOM_FIELD
        : undefined;
}

/** Each name once: two Boards' "Sprint 1" is one value. */
function namedSuggestions(items: readonly ListJqlNamed[]): ListJqlSuggestion[] {
    return [...new Set(items.map((item) => item.name))].map((name) => ({
        insert: quote(name),
        label: name,
    }));
}

/** A word offered as it is inserted, without its trailing space. */
function suggestion(insert: string): ListJqlSuggestion {
    return { insert, label: insert.trim() };
}

/** Walks the complete tokens; `undefined` once they leave the grammar. */
function suggestionState(
    tokens: readonly Token[],
    names: ListJqlNames
): SuggestionState | undefined {
    let state: SuggestionState = { depth: 0, name: "field" };
    const word = (token: Token, keyword: string) =>
        token.kind === "word" && token.text.toLowerCase() === keyword;
    const isValue = (token: Token) =>
        token.kind === "word" || token.kind === "string";
    for (const token of tokens) {
        const { depth } = state;
        switch (state.name) {
            case "after": {
                if (word(token, "and") || word(token, "or")) {
                    state = { depth, name: "field" };
                } else if (token.kind === "rparen" && depth > 0) {
                    state = { depth: depth - 1, name: "after" };
                } else if (word(token, "order") && depth === 0) {
                    state = { depth, name: "by" };
                } else return undefined;
                break;
            }
            case "by": {
                if (!word(token, "by")) return undefined;
                state = { depth, name: "sortField" };
                break;
            }
            case "end": {
                return undefined;
            }
            case "field": {
                if (token.kind === "lparen") {
                    state = { depth: depth + 1, name: "field" };
                } else if (word(token, "order") && depth === 0) {
                    state = { depth, name: "by" };
                } else {
                    const spec = lookupField(token, names);
                    if (!spec) return undefined;
                    state = { depth, name: "op", spec };
                }
                break;
            }
            case "is": {
                if (word(token, "not")) state = { ...state, name: "isNot" };
                else if (word(token, "empty")) state = { depth, name: "after" };
                else return undefined;
                break;
            }
            case "isNot": {
                if (!word(token, "empty")) return undefined;
                state = { depth, name: "after" };
                break;
            }
            case "listNext": {
                if (token.kind === "comma")
                    state = { ...state, name: "listValue" };
                else if (token.kind === "rparen")
                    state = { depth, name: "after" };
                else return undefined;
                break;
            }
            case "listOpen": {
                if (token.kind !== "lparen") return undefined;
                state = { ...state, name: "listValue" };
                break;
            }
            case "listValue": {
                if (!isValue(token)) return undefined;
                state = { ...state, name: "listNext" };
                break;
            }
            case "notIn": {
                if (!word(token, "in")) return undefined;
                state = { ...state, name: "listOpen", operator: "notIn" };
                break;
            }
            case "op": {
                if (token.kind === "op") {
                    state = {
                        ...state,
                        name: "value",
                        operator: token.text as Operator,
                    };
                } else if (word(token, "in")) {
                    state = { ...state, name: "listOpen", operator: "in" };
                } else if (word(token, "not")) {
                    state = { ...state, name: "notIn" };
                } else if (word(token, "is")) {
                    state = { ...state, name: "is" };
                } else return undefined;
                break;
            }
            case "sortDir": {
                if (!word(token, "asc") && !word(token, "desc"))
                    return undefined;
                state = { depth, name: "end" };
                break;
            }
            case "sortField": {
                if (token.kind !== "word") return undefined;
                state = { depth, name: "sortDir" };
                break;
            }
            case "value": {
                if (!isValue(token)) return undefined;
                state = { depth, name: "after" };
                break;
            }
        }
    }
    return state;
}

/** Values a field takes; inserts without the trailing space. */
function valueCandidates(
    state: SuggestionState,
    names: ListJqlNames,
    inList: boolean
): ListJqlSuggestion[] {
    const spec = state.spec;
    if (!spec) return [];
    const empty =
        spec.field === "assignee" || (!inList && spec.canBeEmpty)
            ? [suggestion("EMPTY")]
            : [];
    switch (spec.field) {
        case "archived": {
            return [suggestion("include")];
        }
        case "assignee":
        case "author": {
            return [
                ...(names.meId ? [suggestion("me")] : []),
                ...(spec.field === "assignee" || !inList ? empty : []),
                ...namedSuggestions(names.people),
            ];
        }
        case "blocked":
        case "done":
        case "hasPr":
        case "prMerged": {
            return [suggestion("true"), suggestion("false")];
        }
        case "board": {
            return namedSuggestions(names.boards);
        }
        case "column": {
            return names.columns.map((name) => ({
                insert: quote(name),
                label: name,
            }));
        }
        case "deadline": {
            return state.operator === "="
                ? [suggestion("overdue"), ...empty]
                : [];
        }
        case "epic": {
            return [...empty, ...keyedSuggestions(names.epics)];
        }
        case "estimate": {
            return state.operator === "=" ? empty : [];
        }
        case "label": {
            return [...empty, ...namedSuggestions(names.labels)];
        }
        case "parent": {
            return [...empty, ...keyedSuggestions(names.parents)];
        }
        case "priority": {
            return [
                ...empty,
                ...TASK_PRIORITIES.map((item) => suggestion(item)),
            ];
        }
        case "sprint": {
            return [suggestion("backlog"), ...namedSuggestions(names.sprints)];
        }
        case "type": {
            return TASK_TYPES.map((item) => suggestion(item));
        }
        default: {
            return [];
        }
    }
}
