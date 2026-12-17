import { Search } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Skeleton from "react-loading-skeleton";

import {
    type ListJqlError,
    type ListJqlNames,
    suggestListJql,
} from "@/features/list";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Textarea } from "@/shared/shadcn/ui/textarea";
import { jqlErrorMessage } from "@/widgets/list-page/lib/list-jql-draft";
import {
    jqlKeyAction,
    takeJqlSuggestion,
} from "@/widgets/list-page/lib/list-jql-keys";

type ListJqlEditorProperties = {
    /** True while the text differs from the query that runs. */
    dirty: boolean;
    draft: string;
    /** The parse error to show: set by a search, kept until the text parses. */
    error: ListJqlError | undefined;
    /** Whether the names the text needs are here. */
    load: "error" | "loading" | "ready";
    names: ListJqlNames;
    onDraftChange: (draft: string) => void;
    onRetry: () => void;
    /** Run the text; returns the error when it does not parse. */
    onSearch: () => ListJqlError | undefined;
};

/**
 * The query language box: a text that grows with the query, suggestions for
 * fields, operators and values under it, and the parse error, if any. Enter
 * searches; Shift+Enter starts a new line; the keys of the suggestion list
 * are in `list-jql-keys.ts`.
 */
export function ListJqlEditor({
    dirty,
    draft,
    error,
    load,
    names,
    onDraftChange,
    onRetry,
    onSearch,
}: ListJqlEditorProperties) {
    const { t } = useTranslation("board");
    const inputId = useId();
    const listId = useId();
    const hintId = useId();
    const errorId = useId();
    const input = useRef<HTMLTextAreaElement>(null);
    const [caret, setCaret] = useState(draft.length);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [byKeyboard, setByKeyboard] = useState(false);
    // Where the caret goes once a taken suggestion's text has rendered: armed
    // only when the text changes, so that render is sure to come.
    const pendingCaret = useRef<number | undefined>(undefined);

    useLayoutEffect(() => {
        const at = pendingCaret.current;
        if (at === undefined || !input.current) return;
        pendingCaret.current = undefined;
        input.current.setSelectionRange(at, at);
    });

    if (load === "loading") {
        return (
            <div
                aria-hidden
                className="flex min-w-0 grow basis-64 items-start gap-2"
            >
                <div className="min-w-0 grow">
                    <Skeleton height={36} />
                </div>
                {/* Keeps the Search button's width: nothing moves on load. */}
                <Button
                    className="invisible"
                    size="sm"
                    tabIndex={-1}
                    type="button"
                >
                    <Search data-icon="inline-start" />
                    {t("list.jql.search")}
                </Button>
            </div>
        );
    }

    const suggestions =
        open && load === "ready"
            ? suggestListJql(draft, caret, names)
            : undefined;
    const items = suggestions?.items ?? [];
    const shown = items.length > 0;

    /** The caret to `at` now: the text under it stays as it is. */
    const placeCaret = (at: number) => {
        input.current?.setSelectionRange(at, at);
        setCaret(at);
    };

    const take = (index: number) => {
        if (!suggestions) return;
        const taken = takeJqlSuggestion(draft, suggestions, index);
        if (!taken) return;
        setActive(-1);
        if (taken.draft === draft) {
            placeCaret(taken.caret);
            return;
        }
        pendingCaret.current = taken.caret;
        setCaret(taken.caret);
        onDraftChange(taken.draft);
    };

    const search = () => {
        setOpen(false);
        setActive(-1);
        setByKeyboard(false);
        const failed = onSearch();
        // The caret goes to where the text went wrong.
        if (failed && input.current) {
            input.current.focus();
            placeCaret(failed.at);
        }
    };

    const describedBy = [error ? errorId : undefined, hintId]
        .filter(Boolean)
        .join(" ");

    return (
        <div className="flex min-w-0 grow basis-64 flex-col gap-1.5">
            <div className="flex min-w-0 items-start gap-2">
                <div className="relative min-w-0 grow">
                    <Textarea
                        aria-activedescendant={
                            shown && active >= 0
                                ? `${listId}-${active}`
                                : undefined
                        }
                        aria-autocomplete="list"
                        aria-controls={listId}
                        aria-describedby={describedBy}
                        aria-expanded={shown}
                        aria-invalid={error ? true : undefined}
                        aria-label={t("list.jql.label")}
                        autoCapitalize="off"
                        autoComplete="off"
                        autoCorrect="off"
                        className="max-h-40 min-h-9 resize-none py-1.5 text-code [font-variant-ligatures:none] md:text-code"
                        id={inputId}
                        onBlur={() => setOpen(false)}
                        onChange={(event) => {
                            pendingCaret.current = undefined;
                            onDraftChange(event.target.value);
                            setCaret(event.target.selectionStart);
                            setOpen(true);
                            setByKeyboard(true);
                            setActive(-1);
                        }}
                        onClick={(event) => {
                            setCaret(event.currentTarget.selectionStart);
                            setOpen(true);
                            setByKeyboard(false);
                        }}
                        onFocus={() => {
                            setOpen(true);
                            setByKeyboard(false);
                        }}
                        onKeyDown={(event) => {
                            const action = jqlKeyAction(event, {
                                active,
                                byKeyboard,
                                draft,
                                suggestions: shown ? suggestions : undefined,
                            });
                            if (action.kind === "pass") return;
                            event.preventDefault();
                            switch (action.kind) {
                                case "close": {
                                    setOpen(false);
                                    setActive(-1);
                                    setByKeyboard(false);
                                    break;
                                }
                                case "highlight": {
                                    setActive(action.index);
                                    break;
                                }
                                case "open": {
                                    setCaret(
                                        event.currentTarget.selectionStart
                                    );
                                    setOpen(true);
                                    setByKeyboard(true);
                                    break;
                                }
                                case "search": {
                                    search();
                                    break;
                                }
                                case "take": {
                                    take(action.index);
                                    break;
                                }
                            }
                        }}
                        onSelect={(event) => {
                            setCaret(event.currentTarget.selectionStart);
                        }}
                        placeholder={t("list.jql.placeholder")}
                        role="combobox"
                        rows={1}
                        spellCheck={false}
                        value={draft}
                    />
                    {shown ? (
                        <ul
                            aria-label={t("list.jql.suggestions")}
                            className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md [font-variant-ligatures:none]"
                            id={listId}
                            role="listbox"
                        >
                            {items.map((item, index) => (
                                <li
                                    aria-selected={index === active}
                                    className={cn(
                                        "cursor-pointer truncate rounded-md px-2 py-1.5 text-code",
                                        index === active
                                            ? "bg-accent text-accent-foreground"
                                            : "hover:bg-accent/60"
                                    )}
                                    id={`${listId}-${index}`}
                                    key={`${item.insert}-${index}`}
                                    // Before the box's blur closes the list.
                                    onMouseDown={(event) => {
                                        event.preventDefault();
                                        take(index);
                                    }}
                                    role="option"
                                >
                                    {item.label}
                                </li>
                            ))}
                        </ul>
                    ) : undefined}
                </div>
                <Button
                    disabled={load !== "ready"}
                    onClick={search}
                    size="sm"
                    type="button"
                >
                    <Search data-icon="inline-start" />
                    {t("list.jql.search")}
                </Button>
            </div>
            {load === "error" ? (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                        {t("list.jql.namesFailed")}
                        <Button
                            onClick={onRetry}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {t("list.retry")}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : undefined}
            {error ? (
                <p
                    className="text-sm text-destructive"
                    id={errorId}
                    role="alert"
                >
                    {jqlErrorMessage(t, error)}
                </p>
            ) : undefined}
            <p
                className={cn(
                    "text-sm text-muted-foreground",
                    !dirty && "sr-only"
                )}
                id={hintId}
            >
                {t("list.jql.hint")}
            </p>
        </div>
    );
}
