import {
    Check,
    Copy,
    ExternalLink,
    GitBranch,
    GitPullRequest,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskGitLink } from "@/entities/task";
import type {
    GitLinkChange,
    GitLinkRepository,
} from "@/features/tasks/lib/task-git-links";

import {
    PrChecksSummary,
    PrDiffDialog,
    RequestReviewDialog,
} from "@/features/git-integration/ui";
import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import { ApprovePrDialog } from "@/features/tasks/ui/approve-pr-dialog";
import { ClosePrDialog } from "@/features/tasks/ui/close-pr-dialog";
import { GitLinkMenu } from "@/features/tasks/ui/git-link-menu";
import { MergePrDialog } from "@/features/tasks/ui/merge-pr-dialog";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";

const PR_STATE_CLASS: Record<NonNullable<Task["pr"]>["state"], string> = {
    closed: "text-red-500",
    merged: "text-purple-500",
    open: "text-emerald-500",
};

type GitLinkRowProperties = {
    /** Base branch of this Repository on the Board; null unless Development Board. */
    baseBranch: null | string;
    canEdit: boolean;
    githubToken: null | string;
    /**
     * Accessible name of the row: the Repository, plus the branch / PR when
     * the Repository holds several Git links of the Task (ADR 0036).
     */
    label: string;
    link: TaskGitLink;
    onChange: (change: GitLinkChange) => void;
    /** Unlink with an "Unlinked · Undo" toast. */
    onUnlink: (change: GitLinkChange) => void;
    projectId: string;
    repository: GitLinkRepository;
    task: Task;
};

/**
 * One Git link (ADR 0035): Repository, branch, then the one main action —
 * PR status with checks, or Open PR — and every other action in `⋯`.
 */
export function GitLinkRow({
    baseBranch,
    canEdit,
    githubToken,
    label,
    link,
    onChange,
    onUnlink,
    projectId,
    repository,
    task,
}: GitLinkRowProperties) {
    const { t } = useTranslation("board");
    const actions = useGitLinkActions({
        baseBranch,
        canEdit,
        githubToken,
        link,
        onChange,
        onUnlink,
        projectId,
        repository,
        task,
    });
    const {
        canOpenPr,
        canRequestReview,
        canViewDiff,
        diffOpen,
        handleOpenPr,
        handleRequestReview,
        openPrPending,
        prState,
        requestReviewOpen,
        requestReviewPending,
        setDiffOpen,
        setRequestReviewOpen,
    } = actions;
    const [copied, setCopied] = useState(false);

    const repoFullName = repository.fullName;
    const branchName = link.branchName;
    const pr = link.pr;

    useEffect(() => {
        setCopied(false);
    }, [task.id, repository.id, link.id]);

    const checkoutCommand = branchName
        ? `git checkout ${branchName}`
        : undefined;

    const handleCopyCheckout = async () => {
        if (!checkoutCommand) return;

        try {
            await navigator.clipboard.writeText(checkoutCommand);
            setCopied(true);
            toast.success(t("copiedCheckout"));
            globalThis.setTimeout(() => setCopied(false), 1500);
        } catch {
            toast.error(t("copyFailed"));
        }
    };

    const prTitle = pr
        ? t("github.prLink", {
              number: pr.number,
              state: t(`prState.${prState ?? pr.state}`),
          })
        : "";

    return (
        <>
            <section
                aria-label={label}
                className="flex min-w-0 flex-col gap-1.5 border-t border-primary/15 pt-3"
                data-testid="github-git-link"
            >
                <div className="flex min-w-0 items-center justify-between gap-2">
                    <p className="min-w-0 truncate font-mono text-code font-medium text-foreground">
                        {repoFullName}
                    </p>
                    <GitLinkMenu
                        actions={actions}
                        canEdit={canEdit}
                        label={label}
                        link={link}
                        onCopyCheckout={() => {
                            void handleCopyCheckout();
                        }}
                    />
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                    {branchName ? (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                            <GitBranch
                                aria-hidden
                                className="size-3.5 shrink-0 text-muted-foreground"
                            />
                            <code
                                className="min-w-0 truncate font-mono text-code text-foreground"
                                title={checkoutCommand}
                            >
                                {branchName}
                            </code>
                            <Button
                                aria-label={t("github.copy")}
                                className="shrink-0"
                                onClick={() => {
                                    void handleCopyCheckout();
                                }}
                                size="icon-xs"
                                title={t("github.copy")}
                                type="button"
                                variant="ghost"
                            >
                                {copied ? (
                                    <Check className="size-3.5 text-emerald-500" />
                                ) : (
                                    <Copy className="size-3.5" />
                                )}
                            </Button>
                        </span>
                    ) : undefined}

                    {pr ? (
                        <a
                            className={cn(
                                "inline-flex min-w-0 items-center gap-1.5 rounded-sm text-ui underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
                                PR_STATE_CLASS[prState ?? pr.state]
                            )}
                            href={pr.url}
                            rel="noreferrer"
                            target="_blank"
                        >
                            <GitPullRequest
                                aria-hidden
                                className="size-3.5 shrink-0"
                            />
                            <span className="truncate">{prTitle}</span>
                            <ExternalLink
                                aria-hidden
                                className="size-3 shrink-0"
                            />
                        </a>
                    ) : canOpenPr ? (
                        <Button
                            disabled={openPrPending}
                            onClick={() => {
                                void handleOpenPr();
                            }}
                            size="xs"
                            title={t("github.prTarget", {
                                branch: baseBranch,
                            })}
                            type="button"
                            variant="default"
                        >
                            {openPrPending ? (
                                <Spinner className="size-3.5" />
                            ) : (
                                <GitPullRequest
                                    aria-hidden
                                    className="size-3.5"
                                />
                            )}
                            {t("github.openPr")}
                        </Button>
                    ) : undefined}
                </div>

                {pr ? (
                    <PrChecksSummary
                        githubToken={githubToken}
                        prNumber={pr.number}
                        repoFullName={repoFullName}
                    />
                ) : undefined}

                {diffOpen && pr && canViewDiff && repoFullName ? (
                    <PrDiffDialog
                        onClose={() => setDiffOpen(false)}
                        open
                        prNumber={pr.number}
                        prTitle={prTitle}
                        repoFullName={repoFullName}
                        token={githubToken}
                    />
                ) : undefined}

                {requestReviewOpen && pr && canRequestReview && repoFullName ? (
                    <RequestReviewDialog
                        onClose={() => setRequestReviewOpen(false)}
                        onSubmit={(reviewers) => {
                            void handleRequestReview(reviewers);
                        }}
                        open
                        pending={requestReviewPending}
                        prNumber={pr.number}
                        repoFullName={repoFullName}
                        token={githubToken}
                    />
                ) : undefined}
            </section>

            <ApprovePrDialog actions={actions} prNumber={pr?.number} />
            <MergePrDialog
                actions={actions}
                baseBranch={baseBranch}
                prNumber={pr?.number}
            />
            <ClosePrDialog actions={actions} prNumber={pr?.number} />
        </>
    );
}
