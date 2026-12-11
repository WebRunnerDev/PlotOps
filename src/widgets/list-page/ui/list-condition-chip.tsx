import { X } from "lucide-react";
import { type Ref, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import { TASK_ESTIMATE_VALUES } from "@/entities/task";
import {
    isCompleteListCondition,
    LIST_FLAG_FIELDS,
    LIST_OPERATORS,
    type ListCondition,
    type ListOperator,
    type RemovedReference,
} from "@/features/list";
import { useRetryFocus } from "@/shared/lib/use-retry-focus";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/shared/shadcn/ui/popover";
import {
    describeListCondition,
    listConditionFieldName,
} from "@/widgets/list-page/lib/describe-list-condition";

type ListConditionChipProperties = {
    condition: ListCondition;
    /** Open the editor on mount: a condition just added from the menu. */
    defaultOpen?: boolean;
    /** The edited condition, whenever it is complete. */
    onApply: (condition: ListCondition) => void;
    /** The editor closed; `complete` says whether its condition is. */
    onClose?: (complete: boolean) => void;
    onRemove: () => void;
    options: ListOptions;
    /** What the condition names that is gone: struck, marked, not applied. */
    removed?: RemovedReference;
};

/** Above this many values the editor offers a filter box. */
const FILTER_THRESHOLD = 8;

/**
 * One condition of the List query as a chip: its text opens an editor, the
 * cross removes it. Edits apply as soon as the condition is complete.
 */
export function ListConditionChip({
    condition,
    defaultOpen = false,
    onApply,
    onClose,
    onRemove,
    options,
    removed,
}: ListConditionChipProperties) {
    const { t } = useTranslation("board");
    const [open, setOpen] = useState(defaultOpen);
    // The open editor works on its own copy; a closed chip shows the URL's.
    const [edited, setEdited] = useState(condition);
    const draft = open ? edited : condition;
    const gone = open ? undefined : removed;
    const summary = gone?.whole
        ? listConditionFieldName(condition, options, t)
        : describeListCondition(
              gone
                  ? {
                        ...draft,
                        values: draft.values?.filter(
                            (value) => !gone.values.includes(value)
                        ),
                    }
                  : draft,
              options,
              t
          );
    const label = gone
        ? t(
              gone.whole
                  ? "list.removed.conditionLabel"
                  : "list.removed.valuesLabel",
              { count: gone.values.length, name: summary }
          )
        : summary;
    const text = (
        <>
            <span className={cn("truncate", gone?.whole && "line-through")}>
                {summary}
            </span>
            {gone ? (
                <span
                    aria-hidden
                    className="shrink-0 rounded-sm bg-destructive/10 px-1 text-[0.7rem] font-medium text-destructive"
                >
                    {gone.whole
                        ? t("list.removed.mark")
                        : t("list.removed.partialMark")}
                </span>
            ) : undefined}
        </>
    );
    const editable = !(
        condition.field === "archived" ||
        (condition.field === "deadline" && condition.op === "overdue") ||
        (condition.field === "parent" && condition.op === "isEmpty")
    );

    const change = (next: ListCondition) => {
        setEdited(next);
        if (isCompleteListCondition(next)) onApply(next);
    };

    const chipClass =
        "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 px-2.5 text-[0.8rem] font-medium";

    return (
        <span className="inline-flex max-w-full items-stretch">
            {editable ? (
                <Popover
                    onOpenChange={(nextOpen) => {
                        setOpen(nextOpen);
                        if (nextOpen) setEdited(condition);
                        else onClose?.(isCompleteListCondition(draft));
                    }}
                    open={open}
                >
                    <PopoverTrigger
                        aria-label={t("list.editCondition", { name: label })}
                        className={cn(
                            chipClass,
                            "cursor-pointer rounded-r-none border-r-0 outline-none hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50",
                            !isCompleteListCondition(draft) &&
                                "border-dashed text-muted-foreground",
                            gone?.whole && "text-muted-foreground"
                        )}
                    >
                        {text}
                    </PopoverTrigger>
                    <PopoverContent
                        align="start"
                        className="w-80 max-w-[calc(100vw-2rem)]"
                    >
                        <ConditionEditor
                            condition={draft}
                            onChange={change}
                            onDone={() => {
                                setOpen(false);
                                onClose?.(isCompleteListCondition(draft));
                            }}
                            options={options}
                        />
                    </PopoverContent>
                </Popover>
            ) : (
                // Archived, overdue, root: no reference that can be gone.
                <span className={cn(chipClass, "rounded-r-none border-r-0")}>
                    {text}
                </span>
            )}
            <button
                aria-label={t("list.removeCondition", { name: label })}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-r-full border border-l-0 border-primary/40 bg-primary/5 text-muted-foreground outline-none hover:bg-primary/10 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={onRemove}
                type="button"
            >
                <X aria-hidden className="size-3.5" />
            </button>
        </span>
    );
}

function ConditionEditor({
    condition,
    onChange,
    onDone,
    options,
}: {
    condition: ListCondition;
    onChange: (condition: ListCondition) => void;
    onDone: () => void;
    options: ListOptions;
}) {
    const { t } = useTranslation("board");
    const operators = LIST_OPERATORS[condition.field].filter(
        (op) =>
            // Overdue and "only root" have their own menu entries.
            !(condition.field === "deadline" && op === "overdue") &&
            !(condition.field === "archived")
    );
    const isFlag = LIST_FLAG_FIELDS.has(condition.field);
    const { headingReference, markRetryPressed, retryReference } =
        useRetryFocus(options.load);

    const setOperator = (op: ListOperator) => {
        const base: ListCondition = {
            field: condition.field,
            op,
            ...(condition.fieldId ? { fieldId: condition.fieldId } : {}),
        };
        switch (op) {
            case "between": {
                onChange({ ...base, from: condition.from, to: condition.to });

                break;
            }
            case "contains": {
                onChange({ ...base, text: condition.text ?? "" });

                break;
            }
            case "is":
            case "isNot": {
                onChange(
                    isFlag ? base : { ...base, values: condition.values ?? [] }
                );

                break;
            }
            default: {
                onChange(base);
            }
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <h3
                className="text-ui font-medium outline-none"
                ref={headingReference}
                tabIndex={-1}
            >
                {listConditionFieldName(condition, options, t)}
            </h3>
            {operators.length > 1 ? (
                <div
                    aria-label={t("list.editor.operator")}
                    className="flex flex-wrap gap-1"
                    role="group"
                >
                    {operators.map((op) => (
                        <Button
                            aria-pressed={condition.op === op}
                            key={op}
                            onClick={() => setOperator(op)}
                            size="sm"
                            type="button"
                            variant={
                                condition.op === op ? "secondary" : "ghost"
                            }
                        >
                            {isFlag
                                ? t(
                                      op === "is"
                                          ? "list.editor.flagIs"
                                          : "list.editor.flagIsNot"
                                  )
                                : t(`list.ops.${op}`)}
                        </Button>
                    ))}
                </div>
            ) : undefined}

            {(condition.op === "is" || condition.op === "isNot") && !isFlag ? (
                <ValuePicker
                    load={options.load}
                    onChange={(values) => onChange({ ...condition, values })}
                    onRetry={() => {
                        markRetryPressed();
                        options.retry();
                    }}
                    options={options.values[condition.field] ?? []}
                    retryReference={retryReference}
                    selected={condition.values ?? []}
                />
            ) : undefined}

            {condition.op === "between" ? (
                <RangeEditor condition={condition} onChange={onChange} />
            ) : undefined}

            {condition.op === "contains" ? (
                <TextEditor condition={condition} onChange={onChange} />
            ) : undefined}

            <Button
                className="self-end"
                onClick={onDone}
                size="sm"
                type="button"
                variant="outline"
            >
                {t("list.editor.done")}
            </Button>
        </div>
    );
}

function RangeEditor({
    condition,
    onChange,
}: {
    condition: ListCondition;
    onChange: (condition: ListCondition) => void;
}) {
    const { t } = useTranslation("board");
    const id = useId();
    const isEstimate = condition.field === "estimate";

    const bound = (key: "from" | "to") => (
        <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Label htmlFor={`${id}-${key}`}>{t(`list.editor.${key}`)}</Label>
            {isEstimate ? (
                <select
                    className="h-8 w-full border border-input bg-background px-2 text-ui outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    id={`${id}-${key}`}
                    onChange={(event) =>
                        onChange({
                            ...condition,
                            [key]: event.target.value || undefined,
                        })
                    }
                    value={condition[key] ?? ""}
                >
                    <option value="">—</option>
                    {TASK_ESTIMATE_VALUES.map((value) => (
                        <option key={value} value={String(value)}>
                            {value}
                        </option>
                    ))}
                </select>
            ) : (
                <Input
                    id={`${id}-${key}`}
                    onChange={(event) =>
                        onChange({
                            ...condition,
                            [key]: event.target.value || undefined,
                        })
                    }
                    type="date"
                    value={condition[key] ?? ""}
                />
            )}
        </div>
    );

    return (
        <div className="flex gap-2">
            {bound("from")}
            {bound("to")}
        </div>
    );
}

function TextEditor({
    condition,
    onChange,
}: {
    condition: ListCondition;
    onChange: (condition: ListCondition) => void;
}) {
    const { t } = useTranslation("board");
    const id = useId();
    return (
        <div className="flex flex-col gap-1">
            <Label htmlFor={id}>{t("list.editor.text")}</Label>
            <Input
                autoFocus
                id={id}
                onChange={(event) =>
                    onChange({ ...condition, text: event.target.value })
                }
                placeholder={t("list.editor.textPlaceholder")}
                value={condition.text ?? ""}
            />
        </div>
    );
}

function ValuePicker({
    load,
    onChange,
    onRetry,
    options,
    retryReference,
    selected,
}: {
    load: ListOptions["load"];
    onChange: (values: string[]) => void;
    onRetry: () => void;
    options: ListValueOption[];
    retryReference: Ref<HTMLButtonElement>;
    selected: string[];
}) {
    const { t } = useTranslation("board");
    const id = useId();
    const [filter, setFilter] = useState("");
    const needle = filter.trim().toLowerCase();
    const shown = needle
        ? options.filter((option) =>
              option.label.toLowerCase().includes(needle)
          )
        : options;

    // Some values may already be here (Backlog, Priorities): the rest are
    // still on their way or failed, and the editor says so above them.
    const status =
        load === "error" ? (
            <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    {t("list.editor.loadFailed")}
                    <Button
                        onClick={onRetry}
                        ref={retryReference}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {t("list.retry")}
                    </Button>
                </AlertDescription>
            </Alert>
        ) : load === "loading" ? (
            <p className="text-meta text-muted-foreground" role="status">
                {t("list.editor.loading")}
            </p>
        ) : undefined;

    if (options.length === 0) {
        return (
            status ?? (
                <p className="text-meta text-muted-foreground" role="status">
                    {t("list.editor.noValues")}
                </p>
            )
        );
    }

    return (
        <div className="flex flex-col gap-2">
            {status}
            {options.length > FILTER_THRESHOLD ? (
                <Input
                    aria-label={t("list.editor.filterValues")}
                    autoFocus
                    onChange={(event) => setFilter(event.target.value)}
                    placeholder={t("list.editor.filterValues")}
                    value={filter}
                />
            ) : undefined}
            <ul
                aria-label={t("list.editor.values")}
                className="flex max-h-60 flex-col gap-0.5 overflow-y-auto"
            >
                {shown.map((option, index) => {
                    const checked = selected.includes(option.value);
                    const inputId = `${id}-${index}`;
                    return (
                        <li
                            className="flex items-center gap-2 px-1 py-1 hover:bg-muted"
                            key={option.value}
                        >
                            <Checkbox
                                checked={checked}
                                id={inputId}
                                onCheckedChange={(next) =>
                                    onChange(
                                        next
                                            ? [...selected, option.value]
                                            : selected.filter(
                                                  (value) =>
                                                      value !== option.value
                                              )
                                    )
                                }
                            />
                            <Label
                                className="min-w-0 flex-1 cursor-pointer truncate font-normal"
                                htmlFor={inputId}
                                title={option.label}
                            >
                                {option.label}
                            </Label>
                        </li>
                    );
                })}
                {shown.length === 0 ? (
                    <li className="px-1 py-1 text-meta text-muted-foreground">
                        {t("list.editor.noMatches")}
                    </li>
                ) : undefined}
            </ul>
        </div>
    );
}
