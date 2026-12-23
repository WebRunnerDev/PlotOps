import { z } from "zod";

import {
    type GitCommit,
    githubFetch,
    mapCommit,
} from "@/features/git-integration/api/github-git-api";
import { commitSchema } from "@/features/git-integration/api/github-git-schemas";
import {
    commitsByRepository,
    commitSearchQuery,
} from "@/features/git-integration/lib/task-key-commit-search";

const commitSearchSchema = z.object({
    items: z.array(
        commitSchema.extend({
            repository: z
                .object({ full_name: z.string().optional() })
                .optional(),
        })
    ),
});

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
    const raw = await githubFetch(
        "/search/commits",
        token,
        commitSearchSchema,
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
