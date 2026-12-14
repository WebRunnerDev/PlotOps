import { type Ref, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
    ListOptions,
    ListValueOption,
} from "@/widgets/list-page/model/use-list-options";

import { hasFinePointer } from "@/shared/lib/has-fine-pointer";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";

/** Above this many values the picker offers a filter box. */
const FILTER_THRESHOLD = 8;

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

    // Some values may already be here (Backlog, Priorities, Me, Unassigned):
    // the rest are still on their way or failed, and the editor says so
    // above them.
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
