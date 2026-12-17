// What the List asks before a bulk action, and when: an archive always (each
// Task leaves the List), a field edit from as many Tasks as the Board's
// archive asks at. The question names the action, its value and the count.
import type { TFunction } from "i18next";

import type { ListBulkAction } from "@/widgets/list-page/lib/list-bulk-action";

import { BULK_CONFIRM_THRESHOLD } from "@/features/tasks";

/** An action waiting for the viewer to confirm it, and how the menu named it. */
export type ListBulkPending = {
    action: ListBulkAction;
    /** The submenu's field; empty for an archive. */
    field: string;
    /** The value picked in it; empty for an archive. */
    value: string;
};

/** Whether `action` on `count` selected Tasks asks before it runs. */
export function listBulkAsksFirst(
    action: ListBulkAction,
    count: number
): boolean {
    return action.kind === "archive" || count >= BULK_CONFIRM_THRESHOLD;
}

/**
 * What the confirm dialog says: the action, its value and how many Tasks.
 * An edit is undone from its result; an archive from each Board's Archive.
 */
export function listBulkConfirmCopy(
    { action, field, value }: ListBulkPending,
    count: number,
    t: TFunction<"board">
): {
    confirmLabel: string;
    confirmVariant: "default" | "destructive";
    description: string;
    title: string;
} {
    const edit = {
        confirmLabel: t("list.bulk.change"),
        confirmVariant: "default" as const,
        // Only a new Assignee is enrolled as a Watcher, and undo keeps it.
        description:
            action.kind === "assignee" && action.assigneeId !== null
                ? t("list.bulk.confirmDescriptionAssignee")
                : t("list.bulk.confirmDescription"),
    };
    switch (action.kind) {
        case "addLabel": {
            return {
                ...edit,
                title: t("list.bulk.confirmAddLabelTitle", { count, value }),
            };
        }
        case "archive": {
            return {
                confirmLabel: t("list.bulk.archive"),
                confirmVariant: "destructive",
                description: t("list.bulk.archiveDescription"),
                title: t("list.bulk.archiveTitle", { count }),
            };
        }
        case "removeLabel": {
            return {
                ...edit,
                title: t("list.bulk.confirmRemoveLabelTitle", { count, value }),
            };
        }
        default: {
            return {
                ...edit,
                title: t("list.bulk.confirmSetTitle", { count, field, value }),
            };
        }
    }
}
