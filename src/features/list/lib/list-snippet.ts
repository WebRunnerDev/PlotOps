import { trimSpaces } from "@/features/list/lib/list-query";
import { wordFormHits } from "@/features/list/lib/word-forms";

/** A run of a snippet; `hit` = the text matched it. */
export type SnippetPart = { hit: boolean; text: string };

/**
 * A Comment snippet split into runs to mark where the text hits it: every
 * place the text stands, in any case; when it stands nowhere (Postgres
 * matched a word form), each word form of any query word
 * ({@link wordFormHits}). A key-shaped text marks only itself, as the search
 * matches it.
 */
export function splitSnippetHits(snippet: string, text: string): SnippetPart[] {
    const query = trimSpaces(text).toLowerCase();
    const lower = snippet.toLowerCase();
    // A case change that alters length would shift every range: mark nothing.
    if (!query || lower.length !== snippet.length) {
        return [{ hit: false, text: snippet }];
    }

    const ranges: Array<[number, number]> = [];
    for (
        let at = lower.indexOf(query);
        at !== -1;
        at = lower.indexOf(query, at + query.length)
    ) {
        ranges.push([at, at + query.length]);
    }

    if (ranges.length === 0) {
        for (const { from, to } of wordFormHits(lower, query).words) {
            ranges.push([from, to]);
        }
    }

    const parts: SnippetPart[] = [];
    let cursor = 0;
    for (const [from, to] of ranges) {
        if (from > cursor) {
            parts.push({ hit: false, text: snippet.slice(cursor, from) });
        }
        parts.push({ hit: true, text: snippet.slice(from, to) });
        cursor = to;
    }
    if (cursor < snippet.length) {
        parts.push({ hit: false, text: snippet.slice(cursor) });
    }
    return parts;
}
