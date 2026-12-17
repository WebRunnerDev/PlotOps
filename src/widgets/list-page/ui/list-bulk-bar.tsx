import { Archive, ChevronDown, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ListTask } from "@/features/list";
import type { ListBulkProgress } from "@/widgets/list-page/model/use-list-bulk-actions";
import type { ListOptions } from "@/widgets/list-page/model/use-list-options";

import { columnDisplayName } from "@/entities/board-column";
import { TASK_ESTIMATE_VALUES } from "@/entities/task";
import { LIST_UNASSIGNED } from "@/features/list";
import { TASK_PRIORITIES } from "@/features/tasks";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import { Spinner } from "@/shared/shadcn/ui/spinner";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import {
    type ListBulkAction,
    listBulkColumnChoices,
} from "@/widgets/list-page/lib/list-bulk-action";
import {
    listBulkAsksFirst,
    listBulkConfirmCopy,
    type ListBulkPending,
} from "@/widgets/list-page/lib/list-bulk-confirm";

/** One value in a bulk submenu and the action it runs. */
type BulkItem = { action: ListBulkAction; key: string; label: string };

type ListBulkBarProperties = {
    atLimit: boolean;
    onClear: () => void;
    /** Settles when the action has run over every selected Task. */
    onRun: (action: ListBulkAction) => Promise<void>;
    options: ListOptions;
    permissions: ListBulkPermissions;
    /**
     * Set while an action or its undo runs: every button waits, and the bar
     * shows how far an action got (an undo shows it in its own message).
     */
    progress?: ListBulkProgress;
    selected: readonly ListTask[];
};

/** Which bulk actions the viewer's Role allows, as the Task panel does. */
type ListBulkPermissions = {
    /** Manager+. */
    canArchive: boolean;
    /** Contributor+: Assignee, Priority, Labels, column. */
    canEdit: boolean;
    /** Manager+. */
    canEstimate: boolean;
    /** Manager+. */
    canSprint: boolean;
};

/**
 * What to do with the selected List rows: change one field on all of them
 * (each submenu lists that field's values), archive them, or let them go.
 * Only the actions the viewer's Role allows are offered. A large field edit
 * and every archive ask first (`listBulkAsksFirst`).
 */
export function ListBulkBar({
    atLimit,
    onClear,
    onRun,
    options,
    permissions,
    progress,
    selected,
}: ListBulkBarProperties) {
    const { t } = useTranslation("board");
    // The last action asked about stays after the dialog closes, so its
    // text does not vanish while the dialog animates out.
    const [pending, setPending] = useState<ListBulkPending>();
    const [asking, setAsking] = useState(false);
    const count = selected.length;
    const running = progress !== undefined;
    const ask = (next: ListBulkPending) => {
        setPending(next);
        setAsking(true);
    };
    const request = (item: BulkItem, field: string) => {
        if (listBulkAsksFirst(item.action, count)) {
            ask({ action: item.action, field, value: item.label });
        } else {
            void onRun(item.action);
        }
    };
    const loading = options.load === "loading";

    const selectedBoardIds = new Set(selected.map((task) => task.boardId));
    const sprintChoices = options.sprints.filter(
        (sprint) =>
            (sprint.state === "draft" || sprint.state === "active") &&
            selectedBoardIds.has(sprint.boardId)
    );
    const severalBoards = options.boardNames.size > 1;
    const selectedLabelIds = new Set(selected.flatMap((task) => task.labelIds));
    const removableLabels = (options.values.label ?? []).filter((option) =>
        selectedLabelIds.has(option.value)
    );
    const columnItems = listBulkColumnChoices(
        selected,
        options.columnsByBoardId
    ).map((column) => ({
        action: { columnName: column.name.trim(), kind: "column" as const },
        key: column.name.trim().toLowerCase(),
        label: columnDisplayName(column, t),
    }));

    const emptyText = (text: string) =>
        loading ? t("list.bulk.loading") : text;
    const valueItems = (
        field: "assignee" | "label",
        action: (value: string) => ListBulkAction
    ): BulkItem[] =>
        (options.values[field] ?? []).map((option) => ({
            action: action(option.value),
            key: option.value,
            label: option.label,
        }));

    return (
        <div
            aria-label={t("selection.count", { count })}
            className="flex min-w-0 items-center gap-2 border border-primary bg-popover px-3 py-2 shadow-md"
            role="toolbar"
        >
            <p
                aria-live="polite"
                className="mr-auto min-w-0 truncate text-ui text-muted-foreground tabular-nums"
            >
                {progress && !progress.undoing ? (
                    <span className="inline-flex items-center gap-1.5">
                        <Spinner />
                        {t("list.bulk.running", {
                            done: progress.finished,
                            total: progress.total,
                        })}
                    </span>
                ) : atLimit ? (
                    t("list.bulk.selectedAtLimit", { count })
                ) : (
                    t("selection.count", { count })
                )}
            </p>
            {permissions.canEdit ||
            permissions.canSprint ||
            permissions.canEstimate ? (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        disabled={running}
                        render={<Button size="sm" type="button" />}
                    >
                        {t("list.bulk.change")}
                        <ChevronDown data-icon="inline-end" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                        {permissions.canEdit ? (
                            <>
                                <BulkSubmenu
                                    empty={emptyText(t("list.bulk.noValues"))}
                                    items={valueItems("assignee", (value) => ({
                                        assigneeId:
                                            value === LIST_UNASSIGNED
                                                ? null
                                                : value,
                                        kind: "assignee",
                                    }))}
                                    label={t("list.bulk.assignee")}
                                    onRun={request}
                                />
                                <BulkSubmenu
                                    empty=""
                                    items={TASK_PRIORITIES.map((priority) => ({
                                        action: { kind: "priority", priority },
                                        key: priority,
                                        label: t(`priority.${priority}`),
                                    }))}
                                    label={t("list.bulk.priority")}
                                    onRun={request}
                                />
                                <BulkSubmenu
                                    empty={emptyText(t("list.bulk.noLabels"))}
                                    items={valueItems("label", (labelId) => ({
                                        kind: "addLabel",
                                        labelId,
                                    }))}
                                    label={t("list.bulk.addLabel")}
                                    onRun={request}
                                />
                                <BulkSubmenu
                                    empty={t("list.bulk.noSelectedLabels")}
                                    items={removableLabels.map((option) => ({
                                        action: {
                                            kind: "removeLabel",
                                            labelId: option.value,
                                        },
                                        key: option.value,
                                        label: option.label,
                                    }))}
                                    label={t("list.bulk.removeLabel")}
                                    onRun={request}
                                />
                                <BulkSubmenu
                                    empty={emptyText(t("list.bulk.noValues"))}
                                    items={columnItems}
                                    label={t("list.bulk.column")}
                                    onRun={request}
                                />
                            </>
                        ) : undefined}
                        {permissions.canSprint ? (
                            <BulkSubmenu
                                empty={emptyText(t("list.bulk.noSprints"))}
                                first={{
                                    action: { kind: "sprint", sprintId: null },
                                    key: "backlog",
                                    label: t("sprints.backlog"),
                                }}
                                items={sprintChoices.map((sprint) => ({
                                    action: {
                                        kind: "sprint",
                                        sprintId: sprint.id,
                                    },
                                    key: sprint.id,
                                    label: severalBoards
                                        ? `${sprint.name} · ${options.boardNames.get(sprint.boardId) ?? ""}`
                                        : sprint.name,
                                }))}
                                label={t("list.bulk.sprint")}
                                onRun={request}
                            />
                        ) : undefined}
                        {permissions.canEstimate ? (
                            <BulkSubmenu
                                empty=""
                                items={[
                                    ...TASK_ESTIMATE_VALUES.map((estimate) => ({
                                        action: {
                                            estimate,
                                            kind: "estimate" as const,
                                        },
                                        key: String(estimate),
                                        label: String(estimate),
                                    })),
                                    {
                                        action: {
                                            estimate: null,
                                            kind: "estimate",
                                        },
                                        key: "none",
                                        label: t("list.bulk.noEstimate"),
                                    },
                                ]}
                                label={t("list.bulk.estimate")}
                                onRun={request}
                            />
                        ) : undefined}
                    </DropdownMenuContent>
                </DropdownMenu>
            ) : undefined}
            {permissions.canArchive ? (
                <Button
                    disabled={running}
                    onClick={() =>
                        ask({
                            action: { kind: "archive" },
                            field: "",
                            value: "",
                        })
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    <Archive data-icon="inline-start" />
                    {t("list.bulk.archive")}
                </Button>
            ) : undefined}
            {/* Only its icon on a phone, so the bar keeps to one row. */}
            <Button
                aria-label={t("selection.clear")}
                className="max-sm:px-2"
                disabled={running}
                onClick={onClear}
                size="sm"
                title={t("selection.clear")}
                type="button"
                variant="ghost"
            >
                <X data-icon="inline-start" />
                <span className="max-sm:sr-only">{t("selection.clear")}</span>
            </Button>
            {pending ? (
                <ConfirmDialog
                    cancelLabel={t("list.bulk.cancel")}
                    {...listBulkConfirmCopy(pending, count, t)}
                    onCancel={() => setAsking(false)}
                    onConfirm={() => {
                        // Open, pending, until every Task has been tried.
                        void onRun(pending.action).finally(() => {
                            setAsking(false);
                        });
                    }}
                    open={asking}
                    pending={running}
                />
            ) : undefined}
        </div>
    );
}

/**
 * One field's values as a submenu; picking one runs the action, or asks first.
 * `first` stays on top even when the rest is empty (Backlog over Sprints).
 * Long lists scroll instead of running off the screen.
 */
function BulkSubmenu({
    empty,
    first,
    items,
    label,
    onRun,
}: {
    /** Why there is nothing to pick. */
    empty: string;
    first?: BulkItem;
    items: BulkItem[];
    label: string;
    /** Hears the item picked and the submenu's label, its field. */
    onRun: (item: BulkItem, field: string) => void;
}) {
    return (
        <DropdownMenuSub>
            <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                {[...(first ? [first] : []), ...items].map((item) => (
                    <DropdownMenuItem
                        key={item.key}
                        onClick={() => onRun(item, label)}
                    >
                        <span className="max-w-64 truncate" title={item.label}>
                            {item.label}
                        </span>
                    </DropdownMenuItem>
                ))}
                {items.length === 0 ? (
                    <DropdownMenuItem disabled>{empty}</DropdownMenuItem>
                ) : undefined}
            </DropdownMenuSubContent>
        </DropdownMenuSub>
    );
}
