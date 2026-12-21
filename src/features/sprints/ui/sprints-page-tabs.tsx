import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { SprintsPageView } from "@/features/sprints/model/sprints-page-search";

import { cn } from "@/shared/lib/utils";

/** The Sprints / Flow tabs under the Sprints page's title. */
export function SprintsPageTabs({
    boardId,
    projectId,
    view,
}: {
    boardId: string;
    projectId: string;
    view: SprintsPageView;
}) {
    const { t } = useTranslation("board");
    const tabs = [
        { label: t("sprintsPage.tabSprints"), view: "sprints" as const },
        { label: t("sprintsPage.tabFlow"), view: "flow" as const },
    ];
    return (
        <nav aria-label={t("sprintsPage.tabsLabel")} className="flex gap-1">
            {tabs.map((tab) => {
                const current = tab.view === view;
                return (
                    <Link
                        aria-current={current ? "page" : undefined}
                        className={cn(
                            "-mb-px border-b-2 px-3 py-1.5 text-ui transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                            current
                                ? "border-primary text-foreground"
                                : "border-transparent text-muted-foreground hover:text-foreground"
                        )}
                        key={tab.view}
                        params={{ boardId, projectId }}
                        search={tab.view === "flow" ? { view: "flow" } : {}}
                        to="/projects/$projectId/boards/$boardId/sprints"
                    >
                        {tab.label}
                    </Link>
                );
            })}
        </nav>
    );
}
