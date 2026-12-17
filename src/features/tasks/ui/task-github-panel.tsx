import { RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { Task } from "@/entities/task";
import type {
    GitLinkChange,
    GitLinkRepository,
    GitLinkTarget,
} from "@/features/tasks/lib/task-git-links";

import { useGitHubReconnect } from "@/features/auth";
import { GitHubReconnectButton } from "@/features/auth/ui";
import { isGuest } from "@/features/guest-mode";
import { githubPanelNeedsRepo } from "@/features/projects";
import { isSharedBranch } from "@/features/tasks/lib/format-branch";
import { gitLinkRowLabel } from "@/features/tasks/lib/git-link-row-label";
import {
    gitLinkRestoreChange,
    gitTabRepositories,
    linkedGitLinks,
} from "@/features/tasks/lib/task-git-links";
import { useGitAttach } from "@/features/tasks/model/use-git-attach";
import { useRefreshGitLinks } from "@/features/tasks/model/use-refresh-git-links";
import { BranchPatternDialog } from "@/features/tasks/ui/branch-pattern-dialog";
import { GitAttachForm } from "@/features/tasks/ui/git-attach-form";
import { GitAttachMenu } from "@/features/tasks/ui/git-attach-menu";
import { GitLinkRow } from "@/features/tasks/ui/git-link-row";
import { GithubPanelNoRepository } from "@/features/tasks/ui/github-panel-no-repository";
import { TaskGithubCommits } from "@/features/tasks/ui/task-github-commits";
import { Button } from "@/shared/shadcn/ui/button";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type TaskGithubPanelProperties = {
    /** Board-level Allowed head patterns — shared by every Repository. */
    allowedHeadPatterns: string[];
    /** Base branch per Repository id; null for a Repository / non-Development Board. */
    baseBranchFor: (repositoryId: string) => null | string;
    boardId: string;
    /** Drawer edit gate (`canEditTasks && !archived`) — same Role seam as Board. */
    canEdit: boolean;
    githubToken: null | string;
    /** Write one Git link; a new `linkId` adds one (ADR 0036). */
    onGitLinkChange: (target: GitLinkTarget, change: GitLinkChange) => void;
    onLinkedCommitChange: (linkedCommitSha: null | string) => void;
    /** Project id for connect deep-link when no Repository is linked. */
    projectId: string;
    /** The Project's Repositories, in Project order. */
    repositories: GitLinkRepository[];
    task: Task;
};

/**
 * Drawer GitHub block (ADR 0035, 0036): one row per Git link — a Repository
 * may hold several — with branch, then PR status or Open PR (from that row's
 * branch), then a `⋯` menu; the Task's Commits; and a single "+ Link" menu
 * that adds a branch, PR or commit.
 */
export function TaskGithubPanel({
    allowedHeadPatterns,
    baseBranchFor,
    boardId,
    canEdit,
    githubToken,
    onGitLinkChange,
    onLinkedCommitChange,
    projectId,
    repositories,
    task,
}: TaskGithubPanelProperties) {
    const { t } = useTranslation("board");
    const { need: githubReconnectNeed } = useGitHubReconnect();
    const attachment = useGitAttach({
        allowedHeadPatterns,
        boardId,
        canEdit,
        githubToken,
        onGitLinkChange,
        onLinkedCommitChange,
        repositories,
        task,
    });
    const { isRefreshing, refreshGitLinks } = useRefreshGitLinks({
        canEdit,
        projectId,
    });

    if (githubPanelNeedsRepo(repositories)) {
        return <GithubPanelNoRepository projectId={projectId} task={task} />;
    }

    const { attach, changeGitLink, pendingBranch } = attachment;
    const multiRepository = repositories.length > 1;
    const linked = linkedGitLinks(repositories, task.gitLinks);
    const canFetchGithub = Boolean(githubToken);

    /** Unlink right away; the toast's Undo puts the previous Git link back. */
    const unlinkGitLink = (target: GitLinkTarget, change: GitLinkChange) => {
        if (!canEdit) return;
        const previous = task.gitLinks?.find(
            (link) => link.id === target.linkId
        );
        onGitLinkChange(target, change);
        toast(t("github.unlinkedToast"), {
            action: {
                label: t("github.undo"),
                onClick: () => {
                    onGitLinkChange(target, gitLinkRestoreChange(previous));
                },
            },
        });
    };

    const handleUnlinkCommit = () => {
        if (!canEdit) return;
        const previous = task.linkedCommitSha;
        onLinkedCommitChange(null);
        if (!previous) return;
        toast(t("github.unlinkedToast"), {
            action: {
                label: t("github.undo"),
                onClick: () => onLinkedCommitChange(previous),
            },
        });
    };
    const canRefreshLinks = canEdit && !isGuest();

    // Several Git links in one Repository: commits follow the newest own
    // branch; its PR's commits stand in once GitHub deletes that branch.
    const commitRepositories = gitTabRepositories(
        repositories,
        task.gitLinks
    ).map(({ links, repository }) => {
        const branchLink = links.findLast(
            (link) => link.branchName && !isSharedBranch(link.branchName)
        );
        return {
            branchName: branchLink?.branchName ?? undefined,
            fullName: repository.fullName,
            id: repository.id,
            prNumber: branchLink?.pr?.number,
        };
    });

    return (
        <>
            <div
                className="flex min-w-0 flex-col gap-3 rounded-none bg-muted/40 p-3 ring-1 ring-primary/20"
                data-testid="task-github-panel"
            >
                <div className="flex min-w-0 items-center justify-between gap-2">
                    <p className="text-meta font-medium tracking-[0.06em] text-muted-foreground">
                        {t("github.title")}
                    </p>
                    <div className="flex shrink-0 items-center gap-1">
                        {canRefreshLinks ? (
                            <Button
                                aria-label={t("github.refreshLinks")}
                                disabled={isRefreshing}
                                onClick={refreshGitLinks}
                                size="icon-xs"
                                title={t("github.refreshLinksHint")}
                                type="button"
                                variant="ghost"
                            >
                                {isRefreshing ? (
                                    <Spinner className="size-3.5" />
                                ) : (
                                    <RefreshCw
                                        aria-hidden
                                        className="size-3.5"
                                    />
                                )}
                            </Button>
                        ) : undefined}
                        {canEdit ? (
                            <GitAttachMenu
                                canFetchGithub={canFetchGithub}
                                hasLinkedCommit={Boolean(task.linkedCommitSha)}
                                onAttach={attachment.openAttach}
                            />
                        ) : undefined}
                    </div>
                </div>

                {canFetchGithub || !githubReconnectNeed ? undefined : (
                    <div
                        className="flex min-w-0 flex-col items-start gap-2"
                        data-testid="github-reconnect-notice"
                    >
                        <p className="text-ui text-muted-foreground">
                            {t("github.needsToken")}
                        </p>
                        <GitHubReconnectButton size="xs" />
                    </div>
                )}

                {attach && canEdit ? (
                    <GitAttachForm
                        attach={attach}
                        attachment={attachment}
                        repositories={repositories}
                        task={task}
                    />
                ) : undefined}

                {linked.map(({ link, repository }) => (
                    <GitLinkRow
                        baseBranch={baseBranchFor(repository.id)}
                        canEdit={canEdit}
                        githubToken={githubToken}
                        key={link.id}
                        label={gitLinkRowLabel(link, repository, linked)}
                        link={link}
                        onChange={(change) =>
                            changeGitLink(
                                {
                                    linkId: link.id,
                                    repositoryId: repository.id,
                                },
                                change
                            )
                        }
                        onUnlink={(change) =>
                            unlinkGitLink(
                                {
                                    linkId: link.id,
                                    repositoryId: repository.id,
                                },
                                change
                            )
                        }
                        projectId={projectId}
                        repository={repository}
                        task={task}
                    />
                ))}

                <TaskGithubCommits
                    canEdit={canEdit}
                    githubToken={githubToken}
                    linkedCommitSha={task.linkedCommitSha}
                    onUnlinkCommit={handleUnlinkCommit}
                    repositories={commitRepositories}
                    showRepository={multiRepository}
                    taskKey={task.key}
                />
            </div>

            <BranchPatternDialog
                allowedHeadPatterns={allowedHeadPatterns}
                branchName={pendingBranch?.branchName}
                onCancel={attachment.dismissPendingBranch}
                onConfirm={attachment.confirmPendingBranch}
            />
        </>
    );
}
