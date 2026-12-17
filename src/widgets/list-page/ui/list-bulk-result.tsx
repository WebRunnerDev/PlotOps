import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ListTask } from "@/features/list";
import type { ListBulkResult } from "@/widgets/list-page/lib/list-bulk-action";

import { Alert, AlertDescription, AlertTitle } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";

/**
 * The Tasks a bulk action skipped, each with why, until the viewer hides the
 * list: a key opens that Task, «Select skipped» selects the ones shown to try
 * again; without `onSelectSkipped` (none shown, or they are the selection)
 * that button is gone.
 */
export function ListBulkResultAlert({
    onHide,
    onOpenTask,
    onSelectSkipped,
    result,
}: {
    onHide: () => void;
    onOpenTask: (task: ListTask) => void;
    onSelectSkipped?: () => void;
    result: ListBulkResult;
}) {
    const { t } = useTranslation("board");
    const { changed, skipped, unchanged } = result;
    return (
        <Alert className="shadow-md">
            <AlertTitle className="pr-8">
                {t("list.bulk.resultTitle", {
                    done: changed.length,
                    skipped: skipped.length,
                    total: changed.length + skipped.length + unchanged.length,
                })}
            </AlertTitle>
            <Button
                aria-label={t("list.bulk.resultHide")}
                className="absolute top-1.5 right-1.5"
                onClick={onHide}
                size="icon-sm"
                title={t("list.bulk.resultHide")}
                type="button"
                variant="ghost"
            >
                <X />
            </Button>
            <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
                <ul className="flex max-h-16 w-full min-w-0 flex-col gap-1 overflow-y-auto sm:max-h-40">
                    {skipped.map(({ reason, task }) => (
                        <li
                            className="flex min-w-0 flex-wrap items-baseline gap-x-2"
                            key={task.id}
                        >
                            <button
                                aria-label={t("list.bulk.openSkipped", {
                                    key: task.key,
                                    title: task.title,
                                })}
                                className="shrink-0 cursor-pointer font-mono text-code text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                                onClick={() => onOpenTask(task)}
                                type="button"
                            >
                                {task.key}
                            </button>
                            <span
                                className="max-w-full min-w-0 truncate text-foreground sm:max-w-80"
                                title={task.title}
                            >
                                {task.title}
                            </span>
                            <span>— {t(`list.bulk.reasons.${reason}`)}</span>
                        </li>
                    ))}
                </ul>
                {onSelectSkipped ? (
                    <Button
                        className="text-foreground"
                        onClick={onSelectSkipped}
                        size="sm"
                        type="button"
                        variant="outline"
                    >
                        {t("list.bulk.selectSkipped")}
                    </Button>
                ) : undefined}
            </AlertDescription>
        </Alert>
    );
}
