import { GitBranch, GitPullRequest } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { TaskPullRequest } from "@/entities/task";

import {
    formatBranchName,
    isSharedBranch,
} from "@/features/tasks/lib/format-branch";
import { PR_STATE_CLASS } from "@/features/tasks/model/constants";
import { cn } from "@/shared/lib/utils";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/shared/shadcn/ui/tooltip";

type GithubTaskMetaProperties = {
    branchName?: string;
    pr?: TaskPullRequest;
};

export function GithubTaskMeta({ branchName, pr }: GithubTaskMetaProperties) {
    const { t } = useTranslation("board");
    const shared = branchName ? isSharedBranch(branchName) : false;

    if (!branchName && !pr) {
        return;
    }

    return (
        <TooltipProvider delay={200}>
            <div className="flex min-w-0 items-center justify-end gap-2">
                {branchName ? (
                    <Tooltip>
                        <TooltipTrigger
                            className={cn(
                                "inline-flex min-w-0 max-w-38 cursor-default items-center gap-1 text-code",
                                shared
                                    ? "text-muted-foreground/70"
                                    : "text-muted-foreground"
                            )}
                            render={<span />}
                        >
                            <GitBranch
                                aria-hidden
                                className="size-3 shrink-0"
                            />
                            <span className="truncate">
                                {formatBranchName(branchName)}
                            </span>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                            {shared
                                ? `${branchName} · ${t("github.sharedBranchTitle")}`
                                : branchName}
                        </TooltipContent>
                    </Tooltip>
                ) : undefined}

                {pr ? (
                    <Tooltip>
                        <TooltipTrigger
                            render={
                                <a
                                    aria-label={t("prLink", {
                                        number: pr.number,
                                        state: t(`prState.${pr.state}`),
                                    })}
                                    className={cn(
                                        "inline-flex shrink-0 cursor-pointer rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                        PR_STATE_CLASS[pr.state]
                                    )}
                                    href={pr.url}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                    }}
                                    onPointerDown={(event) => {
                                        event.stopPropagation();
                                    }}
                                    rel="noreferrer"
                                    target="_blank"
                                />
                            }
                        >
                            <GitPullRequest aria-hidden className="size-3.5" />
                        </TooltipTrigger>
                        <TooltipContent side="top">
                            {t("prTooltip", {
                                number: pr.number,
                                state: t(`prState.${pr.state}`),
                            })}
                        </TooltipContent>
                    </Tooltip>
                ) : undefined}
            </div>
        </TooltipProvider>
    );
}
