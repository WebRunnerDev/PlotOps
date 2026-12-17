import { ChevronDown, User } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { enUS, ru } from "react-day-picker/locale";
import { useTranslation } from "react-i18next";

import type { TaskAssignee } from "@/entities/task";
import type { ListTask } from "@/features/list";
import type { ListOptions } from "@/widgets/list-page/model/use-list-options";

import { columnDisplayName } from "@/entities/board-column";
import { TASK_ESTIMATE_VALUES } from "@/entities/task";
import {
    parseIsoDate,
    PRIORITY_DOT_CLASS,
    TASK_PRIORITIES,
    toIsoDate,
} from "@/features/tasks";
import { appLocale } from "@/shared/lib/app-locale";
import { hasFinePointer } from "@/shared/lib/has-fine-pointer";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";
import { Calendar } from "@/shared/shadcn/ui/calendar";
import {
    Command,
    CommandEmpty,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/shared/shadcn/ui/command";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/shared/shadcn/ui/popover";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import {
    type ListCellEdit,
    listLabelsEdit,
} from "@/widgets/list-page/lib/list-cell-edit";

/** What the cell pickers offer, from the List's options. */
export type ListCellChoices = {
    columnsByBoardId: ListOptions["columnsByBoardId"];
    labels: ReadonlyArray<{ id: string; name: string }>;
    /** Whether the people, Labels and columns are here yet. */
    load: ListOptions["load"];
    onRetry: () => void;
    people: readonly TaskAssignee[];
};

/** The columns a List cell edits in place. */
export type ListEditableColumn = ListCellEdit["kind"];

/** One value of a single-pick cell. */
type Choice = { icon?: ReactNode; label: string; value: string };

/** Above this many values a picker offers a filter box. */
const FILTER_THRESHOLD = 8;
/** The "no value" choice of Assignee, Priority and Estimate. */
const NONE = "__none__";
const DEADLINE_START_MONTH = new Date(2000, 0);
const DEADLINE_END_MONTH = new Date(new Date().getFullYear() + 10, 11);

/**
 * A List cell the viewer can change: a click anywhere in it, or Enter on
 * its button, opens that field's picker instead of the Task panel. Picking
 * a value saves it and closes the picker; Labels save the ticks once the
 * picker closes. While a save is on its way the cell shows a spinner and
 * opens nothing.
 */
export function ListCellEditor({
    children,
    choices,
    className,
    column,
    onEdit,
    saving,
    task,
}: {
    /** The cell's value, as a read-only cell shows it. */
    children: ReactNode;
    choices: ListCellChoices;
    /** The cell's classes. */
    className?: string;
    column: ListEditableColumn;
    onEdit: (edit: ListCellEdit) => void;
    saving: boolean;
    task: ListTask;
}) {
    const { t } = useTranslation("board");
    const [open, setOpen] = useState(false);
    // The Labels as the picker opened on them, and as ticked since: the
    // difference is saved when it closes.
    const [labels, setLabels] = useState<{
        start: readonly string[];
        ticked: string[];
    }>({ start: [], ticked: [] });
    const focusReference = useRef<HTMLElement>(null);

    const show = () => {
        if (saving) return;
        if (column === "labels") {
            setLabels({ start: task.labelIds, ticked: task.labelIds });
        }
        setOpen(true);
    };
    const close = () => {
        setOpen(false);
        if (column !== "labels") return;
        const edit = listLabelsEdit(labels.start, labels.ticked);
        if (edit) onEdit(edit);
    };
    const pick = (edit: ListCellEdit | undefined) => {
        setOpen(false);
        if (edit) onEdit(edit);
    };

    return (
        <td
            className={cn("p-0 align-middle", className)}
            onClick={(event) => {
                // The row opens the Task panel: this cell opens its picker.
                // Clicks inside the picker reach here through React too.
                event.stopPropagation();
                if (event.target === event.currentTarget && !open) show();
            }}
        >
            <Popover
                onOpenChange={(next) => {
                    if (next) show();
                    else close();
                }}
                open={open}
            >
                <PopoverTrigger
                    aria-busy={saving || undefined}
                    className="group/cell flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-1.5 px-3 py-2 text-left outline-none hover:bg-primary/8 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-expanded:bg-primary/12"
                    render={<button type="button" />}
                >
                    <span className="sr-only">
                        {t("list.cell.edit", {
                            field: t(`list.columns.${column}`),
                            key: task.key,
                        })}
                    </span>
                    <span className="min-w-0 flex-1">{children}</span>
                    {saving ? (
                        <Spinner
                            aria-label={t("list.cell.saving")}
                            className="size-3.5 shrink-0 text-muted-foreground"
                        />
                    ) : (
                        <ChevronDown
                            aria-hidden
                            className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 group-aria-expanded/cell:opacity-100"
                        />
                    )}
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    className={cn(
                        "max-w-[calc(100vw-1rem)] p-0",
                        column === "deadline" ? "w-auto" : "w-64"
                    )}
                    // The calendar takes the first focus of its own.
                    initialFocus={
                        column === "deadline" ? undefined : focusReference
                    }
                >
                    <CellPicker
                        choices={choices}
                        column={column}
                        focusReference={focusReference}
                        labelDraft={labels.ticked}
                        onDone={close}
                        onLabelDraft={(ticked) =>
                            setLabels((current) => ({ ...current, ticked }))
                        }
                        onPick={pick}
                        task={task}
                    />
                </PopoverContent>
            </Popover>
        </td>
    );
}

/** The picker of one field, for one row. */
function CellPicker({
    choices,
    column,
    focusReference,
    labelDraft,
    onDone,
    onLabelDraft,
    onPick,
    task,
}: {
    choices: ListCellChoices;
    column: ListEditableColumn;
    focusReference: RefObject<HTMLElement | null>;
    labelDraft: string[];
    onDone: () => void;
    onLabelDraft: (labelIds: string[]) => void;
    /** Saves an edit and closes; `undefined` closes with nothing to save. */
    onPick: (edit: ListCellEdit | undefined) => void;
    task: ListTask;
}) {
    const { t } = useTranslation("board");
    switch (column) {
        case "assignee": {
            const person = (id: string) =>
                choices.people.find((item) => item.id === id);
            return (
                <ChoiceList
                    choices={[
                        {
                            icon: <User aria-hidden className="size-3.5" />,
                            label: t("fields.memberNone"),
                            value: NONE,
                        },
                        ...choices.people.map((item) => ({
                            label: item.name || t("list.unknown"),
                            value: item.id,
                        })),
                    ]}
                    focusReference={focusReference}
                    label={t("list.columns.assignee")}
                    load={choices.load}
                    onPick={(value) =>
                        onPick(
                            value === (task.assignee?.id ?? NONE)
                                ? undefined
                                : {
                                      assignee:
                                          value === NONE
                                              ? null
                                              : (person(value) ?? null),
                                      kind: "assignee",
                                  }
                        )
                    }
                    onRetry={choices.onRetry}
                    selected={[task.assignee?.id ?? NONE]}
                />
            );
        }
        case "deadline": {
            return (
                <DeadlinePicker
                    onPick={(deadline) =>
                        onPick(
                            deadline === (task.deadline ?? null)
                                ? undefined
                                : { deadline, kind: "deadline" }
                        )
                    }
                    value={task.deadline}
                />
            );
        }
        case "estimate": {
            return (
                <ChoiceList
                    choices={[
                        { label: t("estimate.none"), value: NONE },
                        ...TASK_ESTIMATE_VALUES.map((estimate) => ({
                            label: t("estimate.points", { count: estimate }),
                            value: String(estimate),
                        })),
                    ]}
                    focusReference={focusReference}
                    label={t("list.columns.estimate")}
                    load="ready"
                    onPick={(value) => {
                        const estimate =
                            TASK_ESTIMATE_VALUES.find(
                                (item) => String(item) === value
                            ) ?? null;
                        onPick(
                            estimate === (task.estimate ?? null)
                                ? undefined
                                : { estimate, kind: "estimate" }
                        );
                    }}
                    onRetry={choices.onRetry}
                    selected={[
                        task.estimate === undefined
                            ? NONE
                            : String(task.estimate),
                    ]}
                />
            );
        }
        case "labels": {
            return (
                <div className="flex flex-col">
                    <ChoiceList
                        choices={choices.labels.map((label) => ({
                            label: label.name,
                            value: label.id,
                        }))}
                        focusReference={focusReference}
                        label={t("list.columns.labels")}
                        load={choices.load}
                        onPick={(value) =>
                            onLabelDraft(
                                labelDraft.includes(value)
                                    ? labelDraft.filter((id) => id !== value)
                                    : [...labelDraft, value]
                            )
                        }
                        onRetry={choices.onRetry}
                        selected={labelDraft}
                    />
                    <div className="flex justify-end border-t border-border p-1.5">
                        <Button
                            onClick={onDone}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {t("list.cell.labelsDone")}
                        </Button>
                    </div>
                </div>
            );
        }
        case "priority": {
            return (
                <ChoiceList
                    choices={[
                        { label: t("priority.none"), value: NONE },
                        ...TASK_PRIORITIES.map((priority) => ({
                            icon: (
                                <span
                                    aria-hidden
                                    className={cn(
                                        "size-2 rounded-full",
                                        PRIORITY_DOT_CLASS[priority]
                                    )}
                                />
                            ),
                            label: t(`priority.${priority}`),
                            value: priority,
                        })),
                    ]}
                    focusReference={focusReference}
                    label={t("list.columns.priority")}
                    load="ready"
                    onPick={(value) => {
                        const priority =
                            TASK_PRIORITIES.find((item) => item === value) ??
                            null;
                        onPick(
                            priority === (task.priority ?? null)
                                ? undefined
                                : { kind: "priority", priority }
                        );
                    }}
                    onRetry={choices.onRetry}
                    selected={[task.priority ?? NONE]}
                />
            );
        }
        case "status": {
            const columns = choices.columnsByBoardId.get(task.boardId) ?? [];
            return (
                <ChoiceList
                    choices={columns.map((item) => ({
                        label: columnDisplayName(item, t),
                        value: item.id,
                    }))}
                    focusReference={focusReference}
                    label={t("list.columns.status")}
                    // Columns report no load of their own: until the row's
                    // Board has some, they are on their way.
                    load={columns.length === 0 ? "loading" : "ready"}
                    onPick={(value) => {
                        const target = columns.find(
                            (item) => item.id === value
                        );
                        onPick(
                            target && target.id !== task.status
                                ? { column: target, kind: "status" }
                                : undefined
                        );
                    }}
                    onRetry={choices.onRetry}
                    selected={[task.status]}
                />
            );
        }
    }
}

/**
 * A field's values as a list to move through with the arrow keys and pick
 * with Enter or a click; the current ones carry a tick. A long list gets a
 * filter box. While the values load, or when they failed, it says so.
 */
function ChoiceList({
    choices,
    focusReference,
    label,
    load,
    onPick,
    onRetry,
    selected,
}: {
    choices: Choice[];
    /** Gets what the picker focuses when it opens. */
    focusReference: RefObject<HTMLElement | null>;
    /** The field, for screen readers. */
    label: string;
    load: ListOptions["load"];
    onPick: (value: string) => void;
    onRetry: () => void;
    selected: readonly string[];
}) {
    const { t } = useTranslation("board");
    const withFilter = choices.length > FILTER_THRESHOLD;
    // On a phone, focus in the filter box would open the keyboard over the
    // list: the list itself takes the keys then.
    const focusInput = withFilter && hasFinePointer();

    return (
        <Command
            aria-label={label}
            // Arrow keys start from the value the cell holds.
            defaultValue={selected[0]}
            // Matches the names only: ids would match any letters typed.
            filter={(_, search, keywords) =>
                (keywords ?? [])
                    .join(" ")
                    .toLowerCase()
                    .includes(search.trim().toLowerCase())
                    ? 1
                    : 0
            }
            loop
            ref={(node) => {
                if (!focusInput) focusReference.current = node;
            }}
            tabIndex={-1}
        >
            {withFilter ? (
                <CommandInput
                    placeholder={t("list.editor.filterValues")}
                    ref={(node) => {
                        if (focusInput) focusReference.current = node;
                    }}
                />
            ) : undefined}
            {load === "error" ? (
                <Alert className="m-1 w-auto" variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                        {t("list.editor.loadFailed")}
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
            {load === "loading" && choices.length === 0 ? (
                <p
                    className="px-2 py-1.5 text-meta text-muted-foreground"
                    role="status"
                >
                    {t("list.editor.loading")}
                </p>
            ) : (
                <CommandList className="max-h-60">
                    <CommandEmpty className="px-2 py-3 text-meta text-muted-foreground">
                        {choices.length === 0
                            ? t("list.editor.noValues")
                            : t("list.editor.noMatches")}
                    </CommandEmpty>
                    {choices.map((choice) => {
                        const checked = selected.includes(choice.value);
                        return (
                            <CommandItem
                                aria-checked={checked}
                                data-checked={checked}
                                key={choice.value}
                                keywords={[choice.label]}
                                onSelect={() => onPick(choice.value)}
                                value={choice.value}
                            >
                                {choice.icon ? (
                                    <span className="flex size-4 items-center justify-center">
                                        {choice.icon}
                                    </span>
                                ) : undefined}
                                <span
                                    className="min-w-0 flex-1 truncate"
                                    title={choice.label}
                                >
                                    {choice.label}
                                </span>
                            </CommandItem>
                        );
                    })}
                </CommandList>
            )}
        </Command>
    );
}

/** A Deadline from the calendar, or none. */
function DeadlinePicker({
    onPick,
    value,
}: {
    onPick: (deadline: null | string) => void;
    value?: string;
}) {
    const { t } = useTranslation("board");
    const selected = value ? parseIsoDate(value) : undefined;
    return (
        <div className="flex flex-col">
            <Calendar
                captionLayout="dropdown"
                endMonth={DEADLINE_END_MONTH}
                locale={appLocale() === "ru" ? ru : enUS}
                mode="single"
                onSelect={(date) => {
                    if (date) onPick(toIsoDate(date));
                }}
                selected={selected}
                startMonth={DEADLINE_START_MONTH}
            />
            {selected ? (
                <div className="flex justify-end border-t border-border p-1.5">
                    <Button
                        onClick={() => onPick(null)}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {t("fields.deadlineClear")}
                    </Button>
                </div>
            ) : undefined}
        </div>
    );
}
