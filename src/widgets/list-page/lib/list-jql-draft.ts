/**
 * The JQL box's text against the query that runs: what the box shows when
 * the query changes elsewhere (a column header's sort, a chip, Back, Reset),
 * whether it may switch to Basic, and a parse error in words.
 */
import {
    type ListJqlError,
    type ListJqlNames,
    type ListJqlQuery,
    parseListJql,
    printListJql,
    replaceListJqlOrderBy,
} from "@/features/list";

/** Switch to Basic (running the edited text first), or stay and say why. */
type BasicSwitch =
    | { apply?: ListJqlQuery; kind: "switch" }
    | { error: ListJqlError; kind: "blocked"; reason: "error" }
    | { kind: "blocked"; reason: "or" };

/** A query and its text as printed; `printed` absent while the names load. */
type PrintedQuery = { printed: string | undefined; query: ListJqlQuery };

/**
 * Whether the box may switch to Basic. `printed` is the running query's
 * text: a box that still holds it switches as it is, an edited one runs
 * first. A text that does not parse, or that holds an OR, stays in JQL.
 */
export function basicSwitch(
    draft: string,
    printed: string,
    names: ListJqlNames
): BasicSwitch {
    const result = parseListJql(draft, names);
    if (!result.ok) {
        return { error: result.error, kind: "blocked", reason: "error" };
    }
    if (result.query.where) return { kind: "blocked", reason: "or" };
    return printListJql(result.query, names) === printed
        ? { kind: "switch" }
        : { apply: result.query, kind: "switch" };
}

/**
 * Whether the box's text asks for something else than the query that runs:
 * it does not parse, or it parses into another query. Spacing and case
 * alone are no change.
 */
export function jqlDraftDiffers(
    draft: string,
    printed: string,
    names: ListJqlNames
): boolean {
    return draftPrinted(draft, names) !== printed;
}

/** A parse error in words: what is wrong and, where it helps, what fits. */
export function jqlErrorMessage(
    t: (key: string, options?: Record<string, string>) => string,
    error: ListJqlError
): string {
    const expected = error.params.expected;
    return t(`list.jql.errors.${error.code}`, {
        ...error.params,
        ...(expected ? { expected: t(`list.jql.expected.${expected}`) } : {}),
    });
}

/**
 * The box's text once the running query changed. A box that held the old
 * query as printed shows the new one; a text still being edited keeps the
 * edits when only the sort changed (its ORDER BY is rewritten), and gives
 * way to the new query otherwise.
 */
export function syncJqlDraft({
    draft,
    names,
    next,
    previous,
}: {
    draft: string;
    names: ListJqlNames;
    next: { printed: string; query: ListJqlQuery };
    previous: PrintedQuery;
}): string {
    if (previous.printed === undefined) return next.printed;
    const said = draftPrinted(draft, names);
    // The box's own search, as typed: it keeps its spacing and line breaks.
    if (said === next.printed) return draft;
    if (said === previous.printed) return next.printed;
    return sameButSort(previous.query, next.query)
        ? replaceListJqlOrderBy(draft, next.query.sort)
        : next.printed;
}

/** The query a text parses into, printed; `undefined` when it does not parse. */
function draftPrinted(draft: string, names: ListJqlNames): string | undefined {
    const result = parseListJql(draft, names);
    return result.ok ? printListJql(result.query, names) : undefined;
}

function sameButSort(left: ListJqlQuery, right: ListJqlQuery): boolean {
    const rest = (query: ListJqlQuery) =>
        JSON.stringify([query.conditions, query.text, query.where ?? "none"]);
    return rest(left) === rest(right);
}
