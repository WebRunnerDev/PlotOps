import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task, TaskGitLink, TaskPullRequest } from "@/entities/task";
import type { GitMergeMethod } from "@/features/git-integration";
import type {
    GitLinkChange,
    GitLinkRepository,
} from "@/features/tasks/lib/task-git-links";

import { useAuth } from "@/features/auth";
import {
    approvePrErrorKind,
    canFetchPullRequestFiles,
    canReviewGithubPr,
    canWriteGithubPr,
    defaultPullRequestTitle,
    gitHubWriteErrorKind,
    requestReviewErrorKind,
    storesMergedPrState,
    useApprovePullRequest,
    useClosePullRequest,
    useCreatePullRequest,
    useMergePullRequest,
    usePullRequestChecks,
    useReopenPullRequest,
    useRequestPullRequestReviewers,
} from "@/features/git-integration";
import { isGuest } from "@/features/guest-mode";
import { useProjectAccess } from "@/features/projects";
import { isSharedBranch } from "@/features/tasks/lib/format-branch";

type GitLinkActionsOptions = {
    /** Base branch of this Repository on the Board; null unless Development Board. */
    baseBranch: null | string;
    canEdit: boolean;
    githubToken: null | string;
    link: TaskGitLink;
    onChange: (change: GitLinkChange) => void;
    onUnlink: (change: GitLinkChange) => void;
    projectId: string;
    repository: GitLinkRepository;
    task: Task;
};

/**
 * What one Git link offers: the gates, the GitHub writes and the dialogs they
 * go through. Call it once per row: `writeActionPending` covers the row's own
 * mutations, so the menu and the dialogs have to share them.
 */
export function useGitLinkActions({
    baseBranch,
    canEdit,
    githubToken,
    link,
    onChange,
    onUnlink,
    projectId,
    repository,
    task,
}: GitLinkActionsOptions) {
    const { t } = useTranslation("board");
    const { user } = useAuth();
    const { isSettled, role } = useProjectAccess(projectId);
    const createPr = useCreatePullRequest();
    const mergePr = useMergePullRequest();
    const closePr = useClosePullRequest();
    const reopenPr = useReopenPullRequest();
    const approvePr = useApprovePullRequest();
    const requestReview = useRequestPullRequestReviewers();

    const [diffOpen, setDiffOpen] = useState(false);
    const [approveOpen, setApproveOpen] = useState(false);
    const [mergeOpen, setMergeOpen] = useState(false);
    const [closeOpen, setCloseOpen] = useState(false);
    const [requestReviewOpen, setRequestReviewOpen] = useState(false);
    const [mergeMethod, setMergeMethod] = useState<GitMergeMethod>("squash");

    const repoFullName = repository.fullName;
    const branchName = link.branchName;
    const pr = link.pr;
    // Same query as PrChecksSummary (shared cache, no extra request). It
    // carries GitHub's live PR state: the stored `pr_state` lags when a PR is
    // merged or closed outside PlotOps, a webhook is missed, or the PR merged
    // into a non-Base branch (the webhook keeps it pending, ADR 0035). Actions
    // and the badge follow GitHub, so a merged PR offers no Merge.
    const liveChecks = usePullRequestChecks(
        repoFullName,
        pr?.number,
        githubToken
    );
    // Merged is final, so a stored merge wins over a live read cached before it.
    const prState =
        pr?.state === "merged"
            ? "merged"
            : (liveChecks.data?.pr.state ?? pr?.state);

    const canWritePr =
        isSettled &&
        canWriteGithubPr({
            isGuest: isGuest(),
            role,
            task,
            userId: user?.id,
        });
    const canReviewPr =
        isSettled &&
        canReviewGithubPr({
            isGuest: isGuest(),
            role,
            task,
            userId: user?.id,
        });

    useEffect(() => {
        setDiffOpen(false);
        setApproveOpen(false);
        setMergeOpen(false);
        setCloseOpen(false);
        setRequestReviewOpen(false);
        setMergeMethod("squash");
    }, [task.id, repository.id, link.id]);

    const canFetchGithub = Boolean(githubToken && repoFullName);
    const canViewDiff = canFetchPullRequestFiles({
        isGuest: isGuest(),
        prNumber: pr?.number,
        repoFullName,
        token: githubToken,
    });
    const headIsShared = Boolean(branchName && isSharedBranch(branchName));
    const writeActionPending =
        createPr.isPending ||
        mergePr.isPending ||
        closePr.isPending ||
        reopenPr.isPending ||
        approvePr.isPending ||
        requestReview.isPending;
    const canOpenPr =
        canWritePr &&
        canFetchGithub &&
        Boolean(branchName) &&
        Boolean(baseBranch) &&
        !pr &&
        !headIsShared;
    const canMergePr =
        canWritePr &&
        canFetchGithub &&
        prState === "open" &&
        !writeActionPending;
    const canClosePr =
        canWritePr &&
        canFetchGithub &&
        prState === "open" &&
        !writeActionPending;
    // Merged PRs are never reopenable — only `closed` (unmerged) qualifies.
    const canReopenPr =
        canWritePr &&
        canFetchGithub &&
        prState === "closed" &&
        !writeActionPending;
    const canApprovePr =
        canReviewPr &&
        canFetchGithub &&
        prState === "open" &&
        !writeActionPending;
    // Same review gate as Approve; stays true while its own request is in flight
    // so the picker dialog is not torn down mid-submit.
    const canRequestReview =
        canReviewPr && canFetchGithub && prState === "open";

    const toastWriteFailure = (error: unknown, fallbackKey: string) => {
        const kind = gitHubWriteErrorKind(error);
        if (kind === "unknown") {
            toast.error(t(fallbackKey));
            return;
        }
        toast.error(t(`github.writeError.${kind}`));
    };

    const handleOpenPr = async () => {
        if (
            !canOpenPr ||
            !githubToken ||
            !repoFullName ||
            !branchName ||
            !baseBranch
        ) {
            return;
        }

        try {
            const remote = await createPr.mutateAsync({
                base: baseBranch,
                head: branchName,
                repoFullName,
                title: defaultPullRequestTitle(task),
                token: githubToken,
            });
            const nextPr: TaskPullRequest = {
                number: remote.number,
                state: remote.merged_at ? "merged" : remote.state,
                url: remote.url,
            };
            onChange({ pr: nextPr });
            toast.success(t("github.openPrToast", { number: nextPr.number }));
        } catch (error) {
            toastWriteFailure(error, "github.openPrFailed");
        }
    };

    const handleMergeConfirm = async () => {
        if (!canMergePr || !githubToken || !repoFullName || !pr) return;

        try {
            const result = await mergePr.mutateAsync({
                commitTitle: defaultPullRequestTitle(task),
                headBranchName: branchName,
                mergeMethod,
                prNumber: pr.number,
                repoFullName,
                token: githubToken,
            });
            setMergeOpen(false);
            // The stored `open` was stale: sync the link to GitHub's real
            // state instead of claiming a merge that did not happen now.
            if (result.outcome === "closed") {
                onChange({ pr: { ...pr, state: "closed" } });
                toast.error(t("github.mergePrClosed", { number: pr.number }));
                return;
            }
            // Merged into a non-Base branch: GitHub's state shows it, but the
            // link stays pending for this Board like the webhook keeps it.
            const storesMerged = storesMergedPrState({
                baseRef: result.baseRef,
                boardBase: baseBranch,
            });
            if (storesMerged) {
                onChange({ pr: { ...pr, state: "merged" } });
            }
            if (result.outcome === "already_merged") {
                toast.message(
                    storesMerged
                        ? t("github.mergePrAlreadyMerged", {
                              number: pr.number,
                          })
                        : t("github.mergePrMergedElsewhere", {
                              base: result.baseRef,
                              number: pr.number,
                          })
                );
                return;
            }
            toast.success(t("github.mergePrToast", { number: pr.number }));
        } catch (error) {
            toastWriteFailure(error, "github.mergePrFailed");
        }
    };

    const handleCloseConfirm = async () => {
        if (!canClosePr || !githubToken || !repoFullName || !pr) return;

        try {
            await closePr.mutateAsync({
                headBranchName: branchName ?? undefined,
                prNumber: pr.number,
                repoFullName,
                token: githubToken,
            });
            onChange({
                pr: { ...pr, state: "closed" },
            });
            setCloseOpen(false);
            toast.success(t("github.closePrToast", { number: pr.number }));
        } catch (error) {
            toastWriteFailure(error, "github.closePrFailed");
        }
    };

    const handleReopenPr = async () => {
        if (!canReopenPr || !githubToken || !repoFullName || !pr) return;

        try {
            await reopenPr.mutateAsync({
                headBranchName: branchName ?? undefined,
                prNumber: pr.number,
                repoFullName,
                token: githubToken,
            });
            onChange({
                pr: { ...pr, state: "open" },
            });
            toast.success(t("github.reopenPrToast", { number: pr.number }));
        } catch (error) {
            toastWriteFailure(error, "github.reopenPrFailed");
        }
    };

    const handleApprovePr = async () => {
        if (!canApprovePr || !githubToken || !repoFullName || !pr) return;

        try {
            await approvePr.mutateAsync({
                prNumber: pr.number,
                repoFullName,
                token: githubToken,
            });
            setApproveOpen(false);
            toast.success(t("github.approvePrToast", { number: pr.number }));
        } catch (error) {
            if (approvePrErrorKind(error) === "own_pr") {
                setApproveOpen(false);
                toast.error(t("github.approvePrFailed"), {
                    description: t("github.approvePrOwnError"),
                });
                return;
            }
            toastWriteFailure(error, "github.approvePrFailed");
        }
    };

    const handleRequestReview = async (reviewers: string[]) => {
        if (
            !canRequestReview ||
            writeActionPending ||
            !githubToken ||
            !repoFullName ||
            !pr ||
            reviewers.length === 0
        ) {
            return;
        }

        try {
            await requestReview.mutateAsync({
                prNumber: pr.number,
                repoFullName,
                reviewers,
                token: githubToken,
            });
            setRequestReviewOpen(false);
            toast.success(
                t("github.requestReviewToast", {
                    number: pr.number,
                    reviewers: reviewers.join(", "),
                })
            );
        } catch (error) {
            const kind = requestReviewErrorKind(error);
            if (kind === "author" || kind === "invalid_reviewer") {
                toast.error(t(`github.requestReviewError.${kind}`));
                return;
            }
            if (kind === "rate_limit") {
                toast.error(t("github.writeError.rate_limit"));
                return;
            }
            toastWriteFailure(error, "github.requestReviewFailed");
        }
    };

    const handleUnlinkBranch = () => {
        if (!canEdit) return;
        onUnlink({ branchName: null });
    };

    const handleUnlinkPr = () => {
        if (!canEdit) return;
        setDiffOpen(false);
        onUnlink({ pr: null });
    };

    const handleUnlinkGitLink = () => {
        if (!canEdit) return;
        setDiffOpen(false);
        onUnlink({ branchName: null, pr: null });
    };

    return {
        approveOpen,
        approvePending: approvePr.isPending,
        canApprovePr,
        canClosePr,
        canMergePr,
        canOpenPr,
        canReopenPr,
        canRequestReview,
        canViewDiff,
        closeOpen,
        closePending: closePr.isPending,
        diffOpen,
        handleApprovePr,
        handleCloseConfirm,
        handleMergeConfirm,
        handleOpenPr,
        handleReopenPr,
        handleRequestReview,
        handleUnlinkBranch,
        handleUnlinkGitLink,
        handleUnlinkPr,
        mergeMethod,
        mergeOpen,
        mergePending: mergePr.isPending,
        openPrPending: createPr.isPending,
        prState,
        requestReviewOpen,
        requestReviewPending: requestReview.isPending,
        setApproveOpen,
        setCloseOpen,
        setDiffOpen,
        setMergeMethod,
        setMergeOpen,
        setRequestReviewOpen,
        writeActionPending,
    };
}
