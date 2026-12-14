import type { ReactNode } from "react";

import { Flag, Kanban, Shapes, Tag, User } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ListCondition, RemovedReference } from "@/features/list";
import type { ListOptions } from "@/widgets/list-page/model/use-list-options";

import { useRetryFocus } from "@/shared/lib/use-retry-focus";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/shared/shadcn/ui/popover";
import {
    pickPinnedValues,
    PINNED_FIELDS,
    pinnedConditionIndex,
    pinnedOptions,
} from "@/widgets/list-page/lib/pinned-filters";

import { ValuePicker } from "./list-value-picker";

type ListPinnedFiltersProperties = {
    conditions: ListCondition[];
    /** The viewer's id, offered first on Assignee as Me. */
    meId: string | undefined;
    onConditionsChange: (
        conditions: ListCondition[],
        history: "push" | "replace"
    ) => void;
    options: ListOptions;
    /** Per condition (same index), what it names that is gone. */
    removed: ReadonlyArray<RemovedReference | undefined>;
};

type PinnedField = (typeof PINNED_FIELDS)[number];

const ICONS: Record<PinnedField, ReactNode> = {
    assignee: <User aria-hidden className="size-3.5" />,
    column: <Kanban aria-hidden className="size-3.5" />,
    label: <Tag aria-hidden className="size-3.5" />,
    priority: <Flag aria-hidden className="size-3.5" />,
    type: <Shapes aria-hidden className="size-3.5" />,
};

/**
 * The pinned pickers under the List's search, always on screen as on the
 * Board: each ticks values of an `is` condition on its field
 * (`pinned-filters.ts`).
 */
export function ListPinnedFilters({
    conditions,
    meId,
    onConditionsChange,
    options,
    removed,
}: ListPinnedFiltersProperties) {
    const { t } = useTranslation("board");
    return (
        <div
            aria-label={t("list.pinned.label")}
            className="flex flex-wrap items-center gap-2"
            role="group"
        >
            {PINNED_FIELDS.map((field) => (
                <PinnedPicker
                    conditions={conditions}
                    field={field}
                    key={field}
                    meId={meId}
                    onConditionsChange={onConditionsChange}
                    options={options}
                    removed={removed}
                />
            ))}
        </div>
    );
}

function PinnedPicker({
    conditions,
    field,
    meId,
    onConditionsChange,
    options,
    removed,
}: ListPinnedFiltersProperties & { field: PinnedField }) {
    const { t } = useTranslation("board");
    const { headingReference, markRetryPressed, retryReference } =
        useRetryFocus(options.load);
    const name = t(`list.pinned.fields.${field}`);
    const choices = pinnedOptions(
        field,
        options.values[field] ?? [],
        meId ? { id: meId, label: t("list.pinned.me") } : undefined
    );
    const at = pinnedConditionIndex(conditions, field);
    const selected = at === undefined ? [] : (conditions[at]?.values ?? []);
    const gone = at === undefined ? [] : (removed[at]?.values ?? []);
    // A value that is gone is not applied: its struck chip shows it instead.
    const applied = selected.filter((value) => !gone.includes(value));
    const labelOf = (value: string) =>
        choices.find((choice) => choice.value === value)?.label ??
        (field === "column"
            ? value
            : options.load === "ready"
              ? t("list.unknown")
              : "…");
    const [only] = applied;
    const summary =
        applied.length === 0
            ? name
            : t("list.chips.values", {
                  field: name,
                  values: applied.map((value) => labelOf(value)).join(", "),
              });

    return (
        <Popover>
            <PopoverTrigger
                aria-label={summary}
                className={cn(
                    "inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-[min(var(--radius-md),12px)] border border-border bg-background px-2.5 text-[0.8rem] font-medium outline-none select-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted",
                    applied.length > 0 && "border-primary/40 bg-primary/5"
                )}
                title={applied.length > 0 ? summary : undefined}
            >
                {ICONS[field]}
                <span className="shrink-0">{name}</span>
                {applied.length === 1 && only !== undefined ? (
                    <span className="max-w-40 truncate text-muted-foreground">
                        {labelOf(only)}
                    </span>
                ) : undefined}
                {applied.length > 1 ? (
                    <Badge
                        className="h-4 min-w-4 rounded-sm px-1 font-mono text-[0.625rem]"
                        variant="secondary"
                    >
                        {applied.length}
                    </Badge>
                ) : undefined}
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className="w-72 max-w-[calc(100vw-2rem)]"
            >
                <div className="flex flex-col gap-3">
                    <h3
                        className="text-ui font-medium outline-none"
                        ref={headingReference}
                        tabIndex={-1}
                    >
                        {name}
                    </h3>
                    <ValuePicker
                        load={options.load}
                        onChange={(values) => {
                            const next = pickPinnedValues(
                                conditions,
                                field,
                                values
                            );
                            onConditionsChange(next.conditions, next.history);
                        }}
                        onRetry={() => {
                            markRetryPressed();
                            options.retry();
                        }}
                        options={choices}
                        retryReference={retryReference}
                        selected={selected}
                    />
                    {selected.length > 0 ? (
                        <Button
                            className="self-start"
                            onClick={() => {
                                const next = pickPinnedValues(
                                    conditions,
                                    field,
                                    []
                                );
                                onConditionsChange(
                                    next.conditions,
                                    next.history
                                );
                            }}
                            size="sm"
                            type="button"
                            variant="ghost"
                        >
                            {t("filters.deselectAll")}
                        </Button>
                    ) : undefined}
                </div>
            </PopoverContent>
        </Popover>
    );
}
