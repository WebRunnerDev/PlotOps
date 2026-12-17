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
 * searches; Shift+Enter starts a new line; Tab or Enter on a highlighted
 * suggestion takes it.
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
    // Where the caret goes after the text changed under it.
    const pendingCaret = useRef<number | undefined>(undefined);

    useLayoutEffect(() => {
        const at = pendingCaret.current;
        if (at === undefined || !input.current) return;
        pendingCaret.current = undefined;
        input.current.setSelectionRange(at, at);
    });

    if (load === "loading") {
        return (
            <div aria-hidden className="min-w-0 grow basis-64">
                <Skeleton height={64} />
            </div>
        );
    }

    const suggestions =
        open && load === "ready"
            ? suggestListJql(draft, caret, names)
            : undefined;
    const items = suggestions?.items ?? [];
    const shown = items.length > 0;

    const moveCaret = (at: number) => {
        pendingCaret.current = at;
        setCaret(at);
    };

    const take = (index: number) => {
        const item = items[index];
        if (!suggestions || !item) return;
        const next =
            draft.slice(0, suggestions.from) +
            item.insert +
            draft.slice(suggestions.to);
        onDraftChange(next);
        moveCaret(suggestions.from + item.insert.length);
        setActive(-1);
    };

    const search = () => {
        setOpen(false);
        setActive(-1);
        const failed = onSearch();
        // The caret goes to where the text went wrong.
        if (failed && input.current) {
            input.current.focus();
            moveCaret(failed.at);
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
                        className="max-h-40 min-h-9 resize-none py-1.5 font-mono text-[0.8125rem] leading-snug md:text-[0.8125rem]"
                        id={inputId}
                        onBlur={() => setOpen(false)}
                        onChange={(event) => {
                            onDraftChange(event.target.value);
                            setCaret(event.target.selectionStart);
                            setOpen(true);
                            setActive(-1);
                        }}
                        onClick={(event) => {
                            setCaret(event.currentTarget.selectionStart);
                            setOpen(true);
                        }}
                        onFocus={() => setOpen(true)}
                        onKeyDown={(event) => {
                            if (event.key === "ArrowDown" && shown) {
                                event.preventDefault();
                                setActive(
                                    (index) => (index + 1) % items.length
                                );
                                return;
                            }
                            if (event.key === "ArrowUp" && shown) {
                                event.preventDefault();
                                setActive((index) =>
                                    index <= 0 ? items.length - 1 : index - 1
                                );
                                return;
                            }
                            if (event.key === "Escape" && shown) {
                                event.preventDefault();
                                setOpen(false);
                                setActive(-1);
                                return;
                            }
                            if (
                                event.key === "Tab" &&
                                shown &&
                                !event.shiftKey
                            ) {
                                event.preventDefault();
                                take(Math.max(active, 0));
                                return;
                            }
                            if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                if (shown && active >= 0) take(active);
                                else search();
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
                            className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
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
