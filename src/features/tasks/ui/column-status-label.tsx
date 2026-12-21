import { useTranslation } from "react-i18next";

import type { ColumnStatus } from "@/features/tasks/lib/column-status";

import { columnDisplayName } from "@/entities/board-column";

/**
 * A Task's status as text: its column's name; the stored status when the
 * loaded columns have no such column; an ellipsis while the columns load;
 * "Status unknown" when they failed. Never a raw column id read as "no
 * columns" while they load (TASK-322).
 */
export function ColumnStatusLabel({
    className,
    status,
    storedStatus,
}: {
    className?: string;
    status: ColumnStatus;
    /** `task.status`, shown when the loaded columns lack it. */
    storedStatus: string;
}) {
    const { t } = useTranslation("board");

    return (
        <span className={className} title={t("fields.status")}>
            {status.kind === "column"
                ? columnDisplayName(status.column, t)
                : null}
            {status.kind === "missing" ? storedStatus : null}
            {status.kind === "loading" ? (
                <>
                    <span aria-hidden>…</span>
                    <span className="sr-only">{t("common:loading")}</span>
                </>
            ) : null}
            {status.kind === "error" ? t("columns.statusUnknown") : null}
        </span>
    );
}
