import type { ReactNode } from "react";

import { LoaderCircleIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
    type QueryLoad,
    resolveQueryLoadView,
} from "@/shared/lib/query-load-view";
import { Button } from "@/shared/shadcn/ui/button";

type TaskCandidatesLoadProperties = {
    /** The picker, shown once the Project Tasks list has loaded. */
    children: ReactNode;
    /** `toQueryLoad` of the Project Tasks query the picker searches. */
    load: QueryLoad;
    onRetry: () => void;
};

/**
 * Holds a Task picker back until the Project Tasks list it searches has
 * loaded: before that (or after it failed) an empty list would read as
 * "No matching Tasks." Loading and errors follow the shared rule in
 * `@/shared/lib/query-load-view`.
 */
export function TaskCandidatesLoad({
    children,
    load,
    onRetry,
}: TaskCandidatesLoadProperties) {
    const { t } = useTranslation("board");
    const view = resolveQueryLoadView({ projectTasks: load });

    if (view.kind === "loading") {
        return (
            <p className="flex h-8 items-center gap-2 text-ui text-muted-foreground">
                <LoaderCircleIcon
                    aria-hidden
                    className="size-4 shrink-0 motion-safe:animate-spin"
                />
                {t("taskCandidates.loading")}
            </p>
        );
    }
    if (view.kind === "error") {
        return (
            <div className="flex flex-col items-start gap-2">
                <p className="text-ui text-destructive">
                    {t("taskCandidates.loadFailed")}
                </p>
                <Button
                    onClick={onRetry}
                    size="sm"
                    type="button"
                    variant="outline"
                >
                    {t("taskCandidates.retry")}
                </Button>
            </div>
        );
    }
    return children;
}
