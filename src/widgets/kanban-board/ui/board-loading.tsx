import { useTranslation } from "react-i18next";

import { Card, CardContent, CardHeader } from "@/shared/shadcn/ui/card";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";

// The skeleton stands where the loaded Board will: its frames repeat the
// layout classes of `board-page.tsx`, `kanban-board.tsx`, `kanban-column.tsx`,
// `BoardTaskToolbar` and `TaskCard`. A layout change there changes this file
// too; `e2e/guest-board-loading.spec.ts` compares the two in a browser.

/** Cards per column; `true` is a card with a branch and Labels. */
const COLUMN_CARDS: ReadonlyArray<readonly boolean[]> = [
    [true, false, true],
    [true, true],
    [false, true, false],
    [true],
];

/** The toolbar's sections: a text label, then its controls. */
const TOOLBAR_SECTIONS = [
    {
        controls: [
            "epics.field",
            "fields.priority",
            "fields.assignee",
            "fields.deadline",
            "fields.labels",
        ],
        label: "filters.label",
    },
    { controls: ["sort.manual"], label: "sort.label" },
    {
        controls: ["filters.hideCompleted", "subtasks.hideToggle"],
        label: "view.label",
    },
] as const;

type BoardLoadingProperties = {
    /** `page` includes header chrome; `columns` is for in-board task fetch. */
    variant?: "columns" | "page";
};

export function BoardLoading({ variant = "page" }: BoardLoadingProperties) {
    const { t } = useTranslation("board");
    const label = <span className="sr-only">{t("loadingBoard")}</span>;

    if (variant === "columns") {
        return (
            <div className="h-full" role="status">
                {label}
                <BoardContentSkeleton />
            </div>
        );
    }

    return (
        <div
            className="@container/board scrollbar-board h-full overflow-x-auto overflow-y-hidden"
            data-testid="board-loading"
            role="status"
        >
            {label}
            <div
                aria-hidden
                className="flex h-full w-max min-w-full flex-col gap-3 pt-2"
            >
                <BoardHeaderSkeleton />
                <div className="min-h-0 min-w-0 flex-1 px-3 sm:px-12">
                    <BoardContentSkeleton />
                </div>
            </div>
        </div>
    );
}

/** The toolbar and the columns: what `KanbanBoard` renders. */
function BoardContentSkeleton() {
    return (
        <div aria-hidden className="flex h-full min-h-0 flex-col gap-3">
            <BoardToolbarSkeleton />
            <div className="flex min-h-0 w-max min-w-full flex-1 items-stretch gap-1">
                {COLUMN_CARDS.map((cards, columnIndex) => (
                    <ColumnSkeleton cards={cards} key={columnIndex} />
                ))}
                {/* The slot of the "Add status" button. */}
                <div className="flex w-48 shrink-0 flex-col pt-0.5">
                    <Skeleton className="m-2 h-4 w-24" />
                </div>
            </div>
        </div>
    );
}

function BoardHeaderSkeleton() {
    return (
        <div className="w-[100cqw] shrink-0 border-b border-primary/25 px-3 py-2 sm:px-12">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="flex items-center gap-2">
                    <Skeleton className="h-3 w-9" />
                    <Skeleton className="h-7 w-36" />
                </div>
                <div className="flex h-8 items-center px-1.5">
                    <Skeleton className="h-4 w-20" />
                </div>
                <div className="flex min-w-0 flex-wrap gap-2">
                    <Skeleton className="h-6 w-64" />
                    <Skeleton className="h-6 w-18" />
                </div>
                <Skeleton className="ml-auto h-9 w-21 sm:h-6" />
            </div>
        </div>
    );
}

/**
 * Each block holds its control's own label, unseen, so the row wraps where
 * the loaded one does in every language.
 */
function BoardToolbarSkeleton() {
    const { t } = useTranslation("board");

    return (
        <div className="flex w-[calc(100cqw-1.5rem)] shrink-0 flex-col gap-2 sm:w-[calc(100cqw-6rem)]">
            <div className="flex min-w-0 items-center gap-2">
                <Skeleton className="h-8 min-w-0 flex-1 sm:max-w-sm" />
                {/* On a phone the controls sit behind one "Filters" button. */}
                <Skeleton className="h-8 w-20 shrink-0 sm:hidden" />
            </div>
            <div className="hidden min-w-0 flex-wrap items-center gap-y-2 sm:flex">
                {TOOLBAR_SECTIONS.map(({ controls, label }) => (
                    <div
                        className="flex min-w-0 flex-wrap items-center gap-2 not-first:ml-3 not-first:border-l not-first:border-primary/20 not-first:pl-3"
                        key={label}
                    >
                        <Skeleton className="flex h-3 items-center gap-1.5 overflow-hidden text-meta">
                            <span className="size-3.5 shrink-0" />
                            <span className="invisible">{t(label)}</span>
                        </Skeleton>
                        {controls.map((control) => (
                            <Skeleton
                                className="flex h-7 max-w-full items-center gap-1.5 border border-transparent px-2.5 text-[0.8rem] font-medium"
                                key={control}
                            >
                                {/* The sort control has no icon. */}
                                {control === "sort.manual" ? undefined : (
                                    <span className="size-3.5 shrink-0" />
                                )}
                                <span className="invisible min-w-0 truncate">
                                    {t(control)}
                                </span>
                            </Skeleton>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}

function CardSkeleton({ detailed }: { detailed: boolean }) {
    return (
        <Card
            className="shrink-0 rounded-none bg-background py-2.5 ring-1 ring-border"
            size="sm"
        >
            <CardHeader className="gap-2">
                <div className="flex h-5 items-center gap-1.5">
                    <Skeleton className="size-3.5" />
                    <Skeleton className="h-3 w-14" />
                </div>
                <div className="flex h-4.5 items-center">
                    <Skeleton className="h-3.5 w-4/5" />
                </div>
                {detailed ? (
                    <>
                        <Skeleton className="h-6 w-full" />
                        <Skeleton className="h-5 w-16" />
                    </>
                ) : undefined}
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="size-6" />
            </CardContent>
        </Card>
    );
}

function ColumnSkeleton({ cards }: { cards: readonly boolean[] }) {
    return (
        <div
            className="flex h-full min-h-0 min-w-72 flex-1 shrink-0 flex-col border border-border bg-card/50"
            data-testid="board-loading-column"
        >
            <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
                <div className="flex h-7 flex-1 items-center gap-2">
                    <span className="size-2 shrink-0 bg-muted-foreground/40" />
                    <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="size-3.5" />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-px overflow-hidden p-px">
                {cards.map((detailed, cardIndex) => (
                    <CardSkeleton detailed={detailed} key={cardIndex} />
                ))}
            </div>
            {/* The slot of the "Add task" button. */}
            <div className="border-t border-border px-1 py-1">
                <div className="flex h-9 items-center px-2.5 sm:h-8">
                    <Skeleton className="h-4 w-24" />
                </div>
            </div>
        </div>
    );
}
