import { isGitHubApiError } from "@/features/git-integration/api/github-git-api";
import { GitHubUnexpectedResponseError } from "@/features/git-integration/api/read-github-response";

/**
 * GitHub's commit search allows 30 requests a minute per user. A request it
 * refused (a 4xx: rate limit, no access, unknown Repository) or answered in
 * an unexpected shape fails the same way again and each retry spends the
 * quota, so it is not retried; other failures get React Query's default three
 * retries.
 */
export function shouldRetryCommitSearch(
    failureCount: number,
    error: unknown
): boolean {
    if (isGitHubApiError(error) && error.status >= 400 && error.status < 500) {
        return false;
    }
    if (error instanceof GitHubUnexpectedResponseError) return false;
    return failureCount < 3;
}
