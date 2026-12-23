import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";
import { buttonVariants } from "@/shared/shadcn/ui/button";

/** No active Sprint on the Sprints page: the way to plan one in the Backlog. */
export function EmptyActive({
    boardId,
    hasDrafts,
    projectId,
}: {
    boardId: string;
    hasDrafts: boolean;
    projectId: string;
}) {
    const { t } = useTranslation("board");
    return (
        <div className="flex flex-col items-start gap-3 border border-dashed border-primary/30 bg-card/40 px-4 py-6">
            <p className="text-ui text-muted-foreground">
                {t(
                    hasDrafts
                        ? "sprintsPage.noActiveWithDrafts"
                        : "sprintsPage.noActive"
                )}
            </p>
            <Link
                className={cn(
                    buttonVariants({ size: "sm", variant: "outline" }),
                    "rounded-none"
                )}
                params={{ boardId, projectId }}
                to="/projects/$projectId/boards/$boardId/backlog"
            >
                {t("sprintsPage.goToBacklog")}
                <ArrowRight data-icon="inline-end" />
            </Link>
        </div>
    );
}
