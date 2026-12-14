/**
 * The small outlined trigger of a filter or sort menu in a toolbar (Board
 * filters and sort, the List's pinned pickers, Team Tasks), and the count
 * badge beside its label. A trigger that can be disabled adds its
 * `disabled:` classes with `cn`.
 *
 * Rule: a toolbar menu trigger and its count badge take these classes, not a
 * copy of them (docs/review-patterns.md, "Duplicated code").
 */
export const MENU_TRIGGER_CLASS =
    "inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium outline-none select-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted";

/** The count of values a menu trigger applies, on a `secondary` Badge. */
export const MENU_TRIGGER_BADGE_CLASS =
    "h-4 min-w-4 rounded-sm px-1 font-mono text-[0.625rem]";
