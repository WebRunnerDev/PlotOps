import { Calendar, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
    formatDeadline,
    isDeadlineOverdue,
} from "@/features/tasks/lib/format-deadline";
import { OVERDUE_CLASS } from "@/features/tasks/model/constants";
import { appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";

/**
 * A Task's Deadline in a card or a row. Overdue shows as another icon and a
 * word for screen readers, not by colour alone; a done Task is never overdue.
 */
export function TaskDeadline({
    className,
    deadline,
    iconClassName = "size-3",
    isDone,
}: {
    className?: string;
    /** ISO calendar date `YYYY-MM-DD`. */
    deadline: string;
    iconClassName?: string;
    isDone: boolean;
}) {
    const { t } = useTranslation("board");
    const overdue = !isDone && isDeadlineOverdue(deadline);
    const Icon = overdue ? TriangleAlert : Calendar;
    return (
        <span
            className={cn(
                "inline-flex min-w-0 items-center gap-1",
                className,
                overdue && OVERDUE_CLASS
            )}
        >
            <Icon aria-hidden className={cn("shrink-0", iconClassName)} />
            <span className="truncate">
                {formatDeadline(deadline, appLocale())}
            </span>
            {overdue ? (
                <span className="sr-only">{t("filters.deadline.overdue")}</span>
            ) : undefined}
        </span>
    );
}
