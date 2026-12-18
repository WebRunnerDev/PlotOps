import {
    type GitCommit,
    githubFetch,
    mapCommit,
    type RawCommitPayload,
} from "@/features/git-integration/api/github-git-api";
import {
    commitsByRepository,
    commitSearchQuery,
} from "@/features/git-integration/lib/task-key-commit-search";

/**
 * Commits whose message mentions a task key (Jira-style smart commits), in
 * any of `repoFullNames`, by Repository: one commit search for all of them
 * (`commitSearchQuery`). Requires auth.
 */
export async function searchCommitsByTaskKey(
    repoFullNames: readonly string[],
    taskKey: string,
    token: string
): Promise<Record<string, GitCommit[]>> {
    type SearchItem = RawCommitPayload & {
        repository?: { full_name?: string };
    };

    const raw = await githubFetch<{ items: SearchItem[] }>(
        "/search/commits",
        token,
        { parameters: commitSearchQuery(repoFullNames, taskKey) }
    );
    return commitsByRepository(
        raw.items.map((item) => ({
            commit: mapCommit(item),
            repository: item.repository?.full_name,
        })),
        repoFullNames,
        taskKey
    );
}
