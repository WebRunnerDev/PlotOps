import type { MouseEvent } from "react";

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/shared/shadcn/ui/select";

type VersionNavProperties = {
    currentId: string | undefined;
    items: ReadonlyArray<{ id: string; isUnseen: boolean; label: string }>;
};

/** A plain click jumps; a click that opens a tab stays the browser's. */
export function jumpInPlace(event: MouseEvent, id: string) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
    }
    event.preventDefault();
    jumpToEntry(id);
}

/** Below `lg`: a bar that stays on top, names the entry read and jumps. */
export function VersionBar({ currentId, items }: VersionNavProperties) {
    const { t } = useTranslation("whatsNew");
    // The entry chosen since the list last opened.
    const chosenIdReference = useRef<null | string>(null);

    return (
        <div className="sticky top-0 z-30 -mx-4 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur-md lg:hidden">
            <span aria-hidden className="shrink-0 text-meta text-foreground/75">
                {t("jumpLabel")}
            </span>
            <Select
                items={items.map(({ id, label }) => ({ label, value: id }))}
                onOpenChange={(isOpen) => {
                    if (isOpen) chosenIdReference.current = null;
                }}
                onValueChange={(id) => {
                    chosenIdReference.current = id;
                    if (id) jumpToEntry(id);
                }}
                value={currentId ?? null}
            >
                <SelectTrigger
                    aria-label={t("jumpLabel")}
                    className="min-w-0 flex-1 tabular-nums"
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent
                    alignItemWithTrigger={false}
                    // The trigger comes before the timeline: from there the
                    // next Tab would go back to the first entry.
                    finalFocus={() =>
                        chosenIdReference.current === null
                            ? true
                            : entryHeadingLink(chosenIdReference.current)
                    }
                >
                    {items.map(({ id, isUnseen, label }) => (
                        <SelectItem
                            className="tabular-nums"
                            key={id}
                            value={id}
                        >
                            <span className="inline-flex items-center gap-2">
                                {label}
                                {isUnseen ? <UnseenDot /> : null}
                            </span>
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

/** From `lg`: every version beside the timeline, the one read marked. */
export function VersionRail({ currentId, items }: VersionNavProperties) {
    const { t } = useTranslation("whatsNew");
    const listReference = useRef<HTMLUListElement>(null);

    // Keep the marked link in view when the list is taller than the window.
    // `scrollIntoView` would also move the page.
    useEffect(() => {
        const list = listReference.current;
        const link = list?.querySelector<HTMLElement>("[aria-current]");
        if (!list || !link) return;

        const listBox = list.getBoundingClientRect();
        const linkBox = link.getBoundingClientRect();
        if (linkBox.top < listBox.top) {
            list.scrollTop -= listBox.top - linkBox.top;
        } else if (linkBox.bottom > listBox.bottom) {
            list.scrollTop += linkBox.bottom - listBox.bottom;
        }
    }, [currentId]);

    return (
        <nav
            aria-label={t("jumpLabel")}
            className="sticky top-12 hidden max-h-[calc(100dvh-6rem)] min-w-0 flex-col gap-3 self-start lg:flex"
        >
            <p aria-hidden className="text-meta text-foreground/75">
                {t("jumpLabel")}
            </p>
            <ul
                className="flex min-h-0 flex-col overflow-y-auto scrollbar-board"
                ref={listReference}
            >
                {items.map(({ id, isUnseen, label }) => {
                    const isCurrent = id === currentId;
                    return (
                        <li key={id}>
                            <a
                                aria-current={
                                    isCurrent ? "location" : undefined
                                }
                                className={cn(
                                    "flex min-h-8 items-center gap-2 border-l-2 py-1 pl-3 text-sm tabular-nums hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset",
                                    isCurrent
                                        ? "border-primary font-medium text-foreground"
                                        : "border-border text-foreground/75"
                                )}
                                href={`#${id}`}
                                onClick={(event) => {
                                    jumpInPlace(event, id);
                                }}
                            >
                                {label}
                                {isUnseen ? <UnseenDot /> : null}
                            </a>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}

function entryHeadingLink(id: string) {
    return document.querySelector<HTMLElement>(`#${CSS.escape(id)} h2 a`);
}

/**
 * Replaces the history entry, so the page's «Back» still leaves the page
 * after any number of jumps. A real fragment navigation also moves the
 * keyboard's starting point to the entry, which `scrollIntoView` does not.
 * It drops the entry's state, where the router keeps its place in the
 * history (the direction of page transitions), so that is put back.
 */
function jumpToEntry(id: string) {
    const { state } = globalThis.history;
    globalThis.location.replace(`#${id}`);
    globalThis.history.replaceState(state, "");
}

function UnseenDot() {
    const { t } = useTranslation("whatsNew");

    return (
        <span className="size-1.5 shrink-0 rounded-full bg-primary">
            <span className="sr-only">{t("newBadge")}</span>
        </span>
    );
}
