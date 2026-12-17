import type { TaskGitLink } from "@/entities/task";
import type { GitLinkRepository } from "@/features/tasks/lib/task-git-links";

/**
 * Row name: the Repository alone while it holds one Git link of the Task,
 * else the Repository with that row's branch (or PR) to tell rows apart.
 */
export function gitLinkRowLabel(
    link: TaskGitLink,
    repository: GitLinkRepository,
    linked: readonly { repository: GitLinkRepository }[]
): string {
    const siblings = linked.filter(
        (entry) => entry.repository.id === repository.id
    ).length;
    if (siblings <= 1) return repository.fullName;
    const detail =
        link.branchName ?? (link.pr ? `PR #${link.pr.number}` : undefined);
    return detail ? `${repository.fullName} · ${detail}` : repository.fullName;
}
