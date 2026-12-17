/**
 * The JQL box's keyboard. The suggestion list belongs to the keyboard once
 * typing or Ctrl+Space opened it: arrows move its highlight, Tab takes the
 * highlighted suggestion (else the first). Opened by focus or a click, it is
 * there for the mouse: arrows move the caret between lines and Tab moves
 * focus on. Tab moves on too when taking would leave the text as it is (the
 * caret after `ASC`, offered `ASC` again), so the box is never a trap.
 */
import type { suggestListJql } from "@/features/list";

type JqlKey = { ctrlKey: boolean; key: string; shiftKey: boolean };

/** What a key does; `pass` leaves it to the browser. */
type JqlKeyAction =
    | { index: number; kind: "highlight" }
    | { index: number; kind: "take" }
    | { kind: "close" }
    | { kind: "open" }
    | { kind: "pass" }
    | { kind: "search" };

type JqlList = {
    /** The highlighted suggestion; -1 for none. */
    active: number;
    /** Typing or Ctrl+Space opened the list, not focus or a click. */
    byKeyboard: boolean;
    draft: string;
    /** What the list shows; absent while it is closed. */
    suggestions: JqlSuggestions | undefined;
};

type JqlSuggestions = ReturnType<typeof suggestListJql>;

export function jqlKeyAction(key: JqlKey, list: JqlList): JqlKeyAction {
    const count = list.suggestions?.items.length ?? 0;
    const shown = count > 0;
    if (key.key === " " && key.ctrlKey) return { kind: "open" };
    if (key.key === "ArrowDown" && shown && list.byKeyboard) {
        return { index: (list.active + 1) % count, kind: "highlight" };
    }
    if (key.key === "ArrowUp" && shown && list.byKeyboard) {
        return {
            index: list.active <= 0 ? count - 1 : list.active - 1,
            kind: "highlight",
        };
    }
    if (key.key === "Escape" && shown) return { kind: "close" };
    if (
        key.key === "Tab" &&
        !key.shiftKey &&
        list.suggestions &&
        list.byKeyboard
    ) {
        const index = Math.max(list.active, 0);
        const taken = takeJqlSuggestion(list.draft, list.suggestions, index);
        if (taken && taken.draft !== list.draft) return { index, kind: "take" };
    }
    if (key.key === "Enter" && !key.shiftKey) {
        return shown && list.active >= 0
            ? { index: list.active, kind: "take" }
            : { kind: "search" };
    }
    return { kind: "pass" };
}

/** The text with suggestion `index` taken, and where the caret goes. */
export function takeJqlSuggestion(
    draft: string,
    suggestions: JqlSuggestions,
    index: number
): undefined | { caret: number; draft: string } {
    const item = suggestions.items[index];
    if (!item) return undefined;
    return {
        caret: suggestions.from + item.insert.length,
        draft:
            draft.slice(0, suggestions.from) +
            item.insert +
            draft.slice(suggestions.to),
    };
}
