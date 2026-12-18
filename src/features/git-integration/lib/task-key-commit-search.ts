import type { GitCommit } from "@/features/git-integration/api/github-git-api";

import { textReferencesTaskKey } from "@/features/git-integration/lib/extract-task-key";

/**
 * A commit search's results by Repository, every name given with a list:
 * only commits whose message names the Task key (search also matches it in
 * other fields), matched to the stored name in any letter case.
 */
export function commitsByRepository(
    results: readonly { commit: GitCommit; repository: string | undefined }[],
    repoFullNames: readonly string[],
    taskKey: string
): Record<string, GitCommit[]> {
    const nameOf = new Map(
        repoFullNames.map((name) => [name.toLowerCase(), name])
    );
    const byRepository: Record<string, GitCommit[]> = Object.fromEntries(
        repoFullNames.map((name) => [name, []])
    );
    for (const { commit, repository } of results) {
        const name = nameOf.get(repository?.toLowerCase() ?? "");
        if (name && textReferencesTaskKey(commit.message, taskKey)) {
            byRepository[name]?.push(commit);
        }
    }
    return byRepository;
}

/**
 * The commit search parameters for a Task key over several Repositories:
 * GitHub ORs `repo:` qualifiers, so one request covers them all (its search
 * API allows 30 requests a minute per user), with up to 20 commits each.
 */
export function commitSearchQuery(
    repoFullNames: readonly string[],
    taskKey: string
): { per_page: string; q: string } {
    return {
        per_page: String(Math.min(100, 20 * repoFullNames.length)),
        q: [...repoFullNames.map((name) => `repo:${name}`), taskKey].join(" "),
    };
}
