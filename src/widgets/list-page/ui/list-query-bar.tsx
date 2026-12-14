import { Plus, RotateCcw, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ListOptions } from "@/widgets/list-page/model/use-list-options";

import {
    isCompleteListCondition,
    type ListCondition,
    type ListQuery,
    type RemovedReference,
} from "@/features/list";
import { Button } from "@/shared/shadcn/ui/button";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from "@/shared/shadcn/ui/input-group";
import { Label } from "@/shared/shadcn/ui/label";
import {
    LIST_FIELD_GROUPS,
    LIST_FIELD_MENU,
} from "@/widgets/list-page/lib/list-field-menu";
import { pinnedChipIndexes } from "@/widgets/list-page/lib/pinned-filters";

import { ListConditionChip } from "./list-condition-chip";
import { ListPinnedFilters } from "./list-pinned-filters";

type ListQueryBarProperties = {
    /** True while the query differs from the default, or from the open Saved filter's. */
    canReset: boolean;
    /** The viewer's id: Me on the pinned Assignee picker. */
    meId: string | undefined;
    /** Search the text in Comments too, or stop. */
    onCommentsChange: (comments: boolean) => void;
    /** Replace the conditions; `push` adds a history entry (add / remove). */
    onConditionsChange: (
        conditions: ListCondition[],
        history: "push" | "replace"
    ) => void;
    onReset: () => void;
    onTextChange: (text: string) => void;
    options: ListOptions;
    query: ListQuery;
    /** Per condition (same index), what it names that is gone. */
    removed: ReadonlyArray<RemovedReference | undefined>;
};

/** Text applies after the person stops typing for this long. */
const TEXT_DEBOUNCE_MS = 300;

/** A condition added from the menu that is not complete yet. */
type Draft = {
    condition: ListCondition;
    id: number;
    /** Index in the query once the draft first became complete. */
    index?: number;
};

/**
 * The List query: text search with its "in Comments too" box, the pinned
 * pickers, condition chips, "Add condition", Reset.
 */
export function ListQueryBar({
    canReset,
    meId,
    onCommentsChange,
    onConditionsChange,
    onReset,
    onTextChange,
    options,
    query,
    removed,
}: ListQueryBarProperties) {
    const { t } = useTranslation("board");
    const searchId = useId();
    const commentsId = useId();
    const [text, setText] = useState(query.text);
    const [draft, setDraft] = useState<Draft | undefined>();
    const draftCount = useRef(0);
    const lastSentText = useRef(query.text);

    // The URL changed under the box (Back, Reset): show its text.
    useEffect(() => {
        if (query.text !== lastSentText.current) {
            lastSentText.current = query.text;
            setText(query.text);
        }
    }, [query.text]);

    useEffect(() => {
        if (text === lastSentText.current) return;
        const timer = setTimeout(() => {
            lastSentText.current = text;
            onTextChange(text);
        }, TEXT_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [onTextChange, text]);

    const typeValues = query.conditions
        .filter(
            (condition) => condition.field === "type" && condition.op === "is"
        )
        .flatMap((condition) => condition.values ?? []);
    const customFields = options.customFields.filter(
        (field) =>
            typeValues.length === 0 ||
            field.appliesTo.some((type) => typeValues.includes(type))
    );

    const addCondition = (start: ListCondition) => {
        if (isCompleteListCondition(start)) {
            onConditionsChange([...query.conditions, start], "push");
            return;
        }
        draftCount.current += 1;
        setDraft({ condition: start, id: draftCount.current });
    };

    const applyDraft = (next: ListCondition) => {
        if (!draft) return;
        if (draft.index === undefined) {
            onConditionsChange([...query.conditions, next], "push");
            setDraft({
                ...draft,
                condition: next,
                index: query.conditions.length,
            });
            return;
        }
        onConditionsChange(
            query.conditions.map((condition, index) =>
                index === draft.index ? next : condition
            ),
            "replace"
        );
        setDraft({ ...draft, condition: next });
    };

    // A pinned picker shows its own condition: no chip for it.
    const pinned = pinnedChipIndexes(query.conditions, removed);

    const removeAt = (at: number) => {
        onConditionsChange(
            query.conditions.filter((_, index) => index !== at),
            "push"
        );
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <InputGroup className="max-w-xl grow basis-64">
                    <InputGroupAddon>
                        <Search aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                        aria-label={t("list.searchLabel")}
                        id={searchId}
                        onChange={(event) => setText(event.target.value)}
                        placeholder={
                            query.comments
                                ? t("list.searchPlaceholderComments")
                                : t("list.searchPlaceholder")
                        }
                        type="search"
                        value={text}
                    />
                </InputGroup>
                <div className="flex items-center gap-2">
                    <Checkbox
                        checked={query.comments}
                        id={commentsId}
                        onCheckedChange={(checked) => {
                            onCommentsChange(checked === true);
                        }}
                    />
                    <Label className="cursor-pointer" htmlFor={commentsId}>
                        {t("list.searchComments")}
                    </Label>
                </div>
            </div>

            <ListPinnedFilters
                conditions={query.conditions}
                meId={meId}
                onConditionsChange={onConditionsChange}
                options={options}
                removed={removed}
            />

            <div
                aria-label={t("list.conditionsLabel")}
                className="flex flex-wrap items-center gap-2"
                role="group"
            >
                {query.conditions.map((condition, index) =>
                    draft?.index === index || pinned.has(index) ? undefined : (
                        <ListConditionChip
                            condition={condition}
                            // Place and field name a chip, not its operator or
                            // values: editing those keeps the editor mounted
                            // and open. A closed chip shows the URL's condition.
                            key={`${index}:${condition.field}:${condition.fieldId ?? ""}`}
                            onApply={(next) =>
                                onConditionsChange(
                                    query.conditions.map((item, at) =>
                                        at === index ? next : item
                                    ),
                                    "replace"
                                )
                            }
                            onClose={(complete) => {
                                if (!complete) removeAt(index);
                            }}
                            onRemove={() => removeAt(index)}
                            options={options}
                            removed={removed[index]}
                        />
                    )
                )}
                {draft ? (
                    <ListConditionChip
                        condition={draft.condition}
                        defaultOpen
                        key={`draft-${draft.id}`}
                        onApply={applyDraft}
                        onClose={(complete) => {
                            if (!complete && draft.index !== undefined) {
                                removeAt(draft.index);
                            }
                            // Closed: the query's own chip takes its place.
                            setDraft(undefined);
                        }}
                        onRemove={() => {
                            if (draft.index !== undefined)
                                removeAt(draft.index);
                            setDraft(undefined);
                        }}
                        options={options}
                    />
                ) : undefined}

                <DropdownMenu>
                    <DropdownMenuTrigger
                        render={
                            <Button size="sm" type="button" variant="outline" />
                        }
                    >
                        <Plus data-icon="inline-start" />
                        {t("list.addCondition")}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="start"
                        className="max-h-[min(28rem,70vh)] w-auto min-w-56 overflow-y-auto"
                    >
                        {LIST_FIELD_GROUPS.map((group, groupIndex) => (
                            <DropdownMenuGroup key={group}>
                                {groupIndex > 0 ? (
                                    <DropdownMenuSeparator />
                                ) : undefined}
                                <DropdownMenuLabel>
                                    {t(`list.groups.${group}`)}
                                </DropdownMenuLabel>
                                {LIST_FIELD_MENU.filter(
                                    (entry) => entry.group === group
                                ).map((entry) => (
                                    <DropdownMenuItem
                                        key={entry.labelKey}
                                        onClick={() =>
                                            addCondition(entry.start)
                                        }
                                    >
                                        {t(`list.fields.${entry.labelKey}`)}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuGroup>
                        ))}
                        {customFields.length > 0 ? (
                            <DropdownMenuGroup>
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel>
                                    {t("list.groups.custom")}
                                </DropdownMenuLabel>
                                {customFields.map((field) => (
                                    <DropdownMenuItem
                                        key={field.id}
                                        onClick={() =>
                                            addCondition({
                                                field: "custom",
                                                fieldId: field.id,
                                                op: "contains",
                                                text: "",
                                            })
                                        }
                                    >
                                        <span className="truncate">
                                            {field.name}
                                        </span>
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuGroup>
                        ) : undefined}
                    </DropdownMenuContent>
                </DropdownMenu>

                {canReset ? (
                    <Button
                        onClick={() => {
                            setDraft(undefined);
                            onReset();
                        }}
                        size="sm"
                        type="button"
                        variant="ghost"
                    >
                        <RotateCcw data-icon="inline-start" />
                        {t("list.reset")}
                    </Button>
                ) : undefined}
            </div>
        </div>
    );
}
