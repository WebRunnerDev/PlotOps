import { type Ref, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import { hasFinePointer } from "@/shared/lib/has-fine-pointer";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";

/** Above this many values a picker offers a filter box. */
export const FILTER_THRESHOLD = 8;

/**
 * What a picker says while its values load or after they failed (with
 * Retry); nothing once they are here. Some values may be on hand already
 * (Backlog, Priorities, Me, Unassigned, no Assignee): it goes above them.
 */
export function ListValuesStatus({
    className,
    load,
    onRetry,
    retryReference,
}: {
    className?: string;
    load: ListOptions["load"];
    onRetry: () => void;
    retryReference?: Ref<HTMLButtonElement>;
}) {
    const { t } = useTranslation("board");
    if (load === "error") {
        return (
            <Alert className={className} variant="destructive">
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
        );
    }
    if (load === "loading") {
        return (
            <p
                className={cn("text-meta text-muted-foreground", className)}
                role="status"
            >
                {t("list.editor.loading")}
            </p>
        );
    }
    return;
}

/**
 * The values of an `is` / `is not` condition as ticks, with a filter box for
 * long lists and the values' load state: a condition chip's editor and a
 * pinned picker both use it.
 */
export function ValuePicker({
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

    const status = (
        <ListValuesStatus
            load={load}
            onRetry={onRetry}
            retryReference={retryReference}
        />
    );

    if (options.length === 0) {
        return load === "ready" ? (
            <p className="text-meta text-muted-foreground" role="status">
                {t("list.editor.noValues")}
            </p>
        ) : (
            status
        );
    }

    return (
        <div className="flex flex-col gap-2">
            {status}
            {options.length > FILTER_THRESHOLD ? (
                <Input
                    aria-label={t("list.editor.filterValues")}
                    // On a phone, focus would open the keyboard over the list.
                    autoFocus={hasFinePointer()}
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
