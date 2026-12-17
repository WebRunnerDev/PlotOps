import { useMemo } from "react";

import type { Task } from "@/entities/task";
import type { ProjectBoardRecord } from "@/features/boards";
import type { ProjectRepository } from "@/features/projects";
import type { GitLinkRepository } from "@/features/tasks/lib/task-git-links";
import type { useUpdateTask } from "@/features/tasks/model/use-update-task";

import { canFetchTaskGitTab } from "@/features/git-integration";
import { TaskGitTab } from "@/features/git-integration/ui";
import { isGuest } from "@/features/guest-mode";
import { isSharedBranch } from "@/features/tasks/lib/format-branch";
import { gitTabRepositories } from "@/features/tasks/lib/task-git-links";
import { GithubTaskMeta } from "@/features/tasks/ui/github-task-meta";
import { TaskGithubPanel } from "@/features/tasks/ui/task-github-panel";

/**
 * The Task's Git links: the GitHub panel, or what it was linked to once it is
 * archived, then the Git data of each Repository.
 */
export function TaskDrawerGithub({
    canEdit,
    currentBoard,
    githubToken,
    isArchived,
    projectId,
    repositories,
    task,
    updateTaskDetails,
}: {
    canEdit: boolean;
    currentBoard: ProjectBoardRecord | undefined;
    githubToken: null | string;
    isArchived: boolean;
    projectId: string;
    /** The Project's Repositories (ADR 0035); `[]` when none is linked. */
    repositories: readonly ProjectRepository[];
    task: Task;
    updateTaskDetails: ReturnType<typeof useUpdateTask>["updateTaskDetails"];
}) {
    const gitRepositories = useMemo<GitLinkRepository[]>(
        () =>
            repositories.map((repository) => ({
                fullName: repository.github_full_name,
                id: repository.id,
            })),
        [repositories]
    );
    const baseBranchFor = (repositoryId: string): null | string => {
        if (!currentBoard?.isDevelopment) return null;
        const entry = currentBoard.repositoryBaseBranches.find(
            (item) => item.repositoryId === repositoryId
        );
        if (entry) return entry.baseBranch.trim() || null;
        // Single-repo view kept for Boards seeded before per-Repository rows.
        return gitRepositories.length === 1
            ? (currentBoard.baseBranch ?? null)
            : null;
    };
    const isGuestSessionActive = isGuest();
    return (
        <>
            {isArchived ? (
                (task.gitLinks?.length ?? 0) > 1 ? (
                    <div className="flex flex-col gap-1">
                        {task.gitLinks?.map((link) => (
                            <GithubTaskMeta
                                branchName={link.branchName}
                                key={link.id}
                                pr={link.pr}
                            />
                        ))}
                    </div>
                ) : task.branchName || task.pr ? (
                    <GithubTaskMeta branchName={task.branchName} pr={task.pr} />
                ) : undefined
            ) : (
                <TaskGithubPanel
                    allowedHeadPatterns={
                        currentBoard?.allowedHeadPatterns ?? []
                    }
                    baseBranchFor={baseBranchFor}
                    boardId={task.boardId}
                    canEdit={canEdit}
                    githubToken={githubToken}
                    onGitLinkChange={(gitLink, change) => {
                        updateTaskDetails(task.id, {
                            ...change,
                            gitLink,
                        });
                    }}
                    onLinkedCommitChange={(linkedCommitSha) => {
                        updateTaskDetails(task.id, {
                            linkedCommitSha,
                        });
                    }}
                    projectId={projectId}
                    repositories={gitRepositories}
                    task={task}
                />
            )}

            {/* Live / fixture Git data per Repository — token or guest session */}
            {gitTabRepositories(gitRepositories, task.gitLinks).map(
                ({ links, repository }) => {
                    // Several Git links in one Repository: the Git tab follows the newest.
                    const link = links.at(-1);
                    return canFetchTaskGitTab({
                        isGuest: isGuestSessionActive,
                        repoFullName: repository.fullName,
                        taskKey: task.key,
                        token: githubToken,
                    }) ? (
                        <TaskGitTab
                            branchName={link?.branchName}
                            isShared={
                                link?.branchName
                                    ? isSharedBranch(link.branchName)
                                    : false
                            }
                            key={repository.id}
                            linkedPrNumber={link?.pr?.number}
                            repoFullName={repository.fullName}
                            repositoryLabel={
                                gitRepositories.length > 1
                                    ? repository.fullName
                                    : undefined
                            }
                            token={githubToken}
                        />
                    ) : undefined;
                }
            )}
        </>
    );
}
