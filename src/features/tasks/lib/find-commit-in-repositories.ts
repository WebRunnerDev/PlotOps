import type { GitLinkRepository } from "@/features/tasks/lib/task-git-links";

import { fetchCommitBySha, isGitHubApiError } from "@/features/git-integration";

/** Look a commit up in each Repository in turn; a 404 moves on to the next. */
export async function findCommitInRepositories(
    repositories: readonly GitLinkRepository[],
    sha: string,
    token: string,
    signal: AbortSignal
) {
    let lastError: Error | undefined;
    for (const repository of repositories) {
        try {
            return await fetchCommitBySha(
                repository.fullName,
                sha,
                token,
                signal
            );
        } catch (error) {
            if (isGitHubApiError(error) && error.status === 404) {
                lastError = error;
                continue;
            }
            throw error;
        }
    }
    throw lastError ?? new Error("Commit not found");
}
