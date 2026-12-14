/**
 * Word forms in List text search: Postgres matches Russian word forms by
 * stem; Guest Mode (`run-list-query.ts`) and the snippet marks
 * (`list-snippet.ts`) stand in for that by cutting a query word's last letters
 * the way a stem drops endings («платежами» → «платеж») and taking the words
 * that start with what is left.
 *
 * Rule: this is the one place that rule lives. Matching a Task, placing the
 * snippet window and marking words all read {@link wordFormHits}, so they
 * cannot disagree; each caller only chooses whether every query word must be
 * found (`allFound`) or any found word counts (`words`).
 */

const KEY_SHAPED = /^[a-z]+-\d+$/i;
const WORD = /[\p{L}\p{N}]+/gu;
const NOT_WORD = /[^\p{L}\p{N}]+/u;

/** Words of a text that a query word's form starts. */
export type WordFormHits = {
    /** Every query word starts some word of the text. */
    allFound: boolean;
    /** Each word a query word's form starts: UTF-16 offsets into the lower-cased text. */
    words: Array<{ from: number; to: number }>;
};

/** A text like TASK-12: matched as written, never by word forms. */
export function isKeyShaped(text: string): boolean {
    return KEY_SHAPED.test(text);
}

/** A word without the ending a stemmer would drop. */
export function stemOf(word: string): string {
    if (word.length >= 7) return word.slice(0, -3);
    if (word.length >= 5) return word.slice(0, -1);
    return word;
}

/**
 * The words of `text` that a word form of `query` starts, case ignored. A
 * key-shaped query has no word forms: nothing is found.
 */
export function wordFormHits(text: string, query: string): WordFormHits {
    const lowerQuery = query.toLowerCase();
    const stems = isKeyShaped(lowerQuery)
        ? []
        : lowerQuery
              .split(NOT_WORD)
              .filter(Boolean)
              .map((word) => stemOf(word));
    const found = new Set<string>();
    const words: WordFormHits["words"] = [];
    for (const match of text.toLowerCase().matchAll(WORD)) {
        const starting = stems.filter((stem) => match[0].startsWith(stem));
        if (starting.length === 0) continue;
        for (const stem of starting) found.add(stem);
        words.push({ from: match.index, to: match.index + match[0].length });
    }
    return {
        allFound: stems.length > 0 && stems.every((stem) => found.has(stem)),
        words,
    };
}
