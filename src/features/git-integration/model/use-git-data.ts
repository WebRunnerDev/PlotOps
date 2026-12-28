import { skipToken, useQueries, useQuery } from "@tanstack/react-query";

import type { GitCommit } from "@/features/git-integration/api/github-git-api";

import { useAuth } from "@/features/auth";
import {
    fetchFixtureBranchCommits,
    fetchFixtureBranchPullRequests,
    fetchFixtureCommitBySha,
    fetchFixtureCommitFiles,
    fetchFixturePullRequestChecks,
    fetchFixturePullRequestCommits,
    fetchFixturePullRequestFiles,
    fetchFixtureTaskKeyCommits,
} from "@/features/git-integration/api/fixture-git-api";
import { searchCommitsByTaskKey } from "@/features/git-integration/api/github-commit-search";
import {
    fetchBranchPullRequests,
    fetchCommitBySha,
    fetchCommitFiles,
    fetchLinkedBranchCommits,
    fetchPullRequestChecks,
    fetchPullRequestCommits,
    fetchPullRequestFiles,
    fetchPullRequestReviewerCandidates,
} from "@/features/git-integration/api/github-git-api";
import {
    canFetchPullRequestChecks,
    canFetchPullRequestFiles,
    canFetchTaskGitTab,
} from "@/features/git-integration/lib/can-fetch-git-data";
import {
    mergeRepositoryCommits,
    type RepositoryCommit,
} from "@/features/git-integration/lib/merge-commits";
import { shouldRetryCommitSearch } from "@/features/git-integration/lib/retry-commit-search";
import { isGuest } from "@/features/guest-mode";
import {
    GITHUB_COMMIT_STALE_TIME_MS,
    GITHUB_STALE_TIME_MS,
} from "@/shared/api/stale-times";

import { gitAuthFingerprint, gitKeys } from "./query-keys";

/**
 * Commits by Task key come from GitHub's commit search, 30 requests a minute
 * per user, and every open Task asks for them (its commits list shows
 * without a click). Its index lags pushes by minutes anyway, so a result is
 * kept 10 minutes, not refetched on a return to the tab, and a refused
 * request is not retried; the list's Refresh button still fetches at once.
 */
const TASK_KEY_SEARCH_STALE_TIME_MS = 10 * 60_000;

const TASK_KEY_SEARCH_CACHE = {
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
    retry: shouldRetryCommitSearch,
    staleTime: TASK_KEY_SEARCH_STALE_TIME_MS,
} as const;

type GitQueryFunction<T> = (() => Promise<T>) | typeof skipToken;

type GitQueryOptions = {
    branchName: string | undefined;
    repoFullName: string | undefined;
    token: null | string;
};

/** One of the per-Repository reads of `useTaskCommits`. */
type RepositoryQuery = {
    queryFn: GitQueryFunction<GitCommit[]>;
    queryKey: readonly unknown[];
    retry?: false;
    staleTime: number;
};

type TaskCommitsOptions<R extends TaskCommitsRepository> = {
    linkedCommitSha: string | undefined;
    repositories: readonly R[];
    taskKey: string;
    token: null | string;
};

type TaskCommitsRepository = {
    /** Linked branch of this Repository; shared branches are skipped. */
    branchName: string | undefined;
    fullName: string;
    id: string;
    /** PR of that branch's Git link: its commits stand in for a deleted branch. */
    prNumber?: number;
};

export function useBranchPullRequests({
    branchName,
    repoFullName,
    token,
}: GitQueryOptions) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        queryFn:
            repoFullName && branchName
                ? gitQueryFunction(
                      { guest, token },
                      () =>
                          fetchFixtureBranchPullRequests(
                              repoFullName,
                              branchName
                          ),
                      (token) =>
                          fetchBranchPullRequests(
                              repoFullName,
                              branchName,
                              token
                          )
                  )
                : skipToken,
        queryKey: gitKeys.pullRequests(
            authFingerprint,
            repoFullName ?? "",
            branchName ?? ""
        ),
        staleTime: GITHUB_STALE_TIME_MS,
    });
}

export function useCommitFiles(
    repoFullName: string | undefined,
    sha: string | undefined,
    token: null | string,
    enabled = true
) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        enabled,
        queryFn:
            repoFullName && sha
                ? gitQueryFunction(
                      { guest, token },
                      () => fetchFixtureCommitFiles(repoFullName, sha),
                      (token) => fetchCommitFiles(repoFullName, sha, token)
                  )
                : skipToken,
        queryKey: gitKeys.commitFiles(
            authFingerprint,
            repoFullName ?? "",
            sha ?? ""
        ),
        staleTime: GITHUB_COMMIT_STALE_TIME_MS,
    });
}

export function usePullRequestChecks(
    repoFullName: string | undefined,
    prNumber: number | undefined,
    token: null | string
) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        enabled: canFetchPullRequestChecks({
            isGuest: guest,
            prNumber,
            repoFullName,
            token,
        }),
        queryFn:
            repoFullName && prNumber !== undefined
                ? gitQueryFunction(
                      { guest, token },
                      () =>
                          fetchFixturePullRequestChecks(repoFullName, prNumber),
                      (token) =>
                          fetchPullRequestChecks(repoFullName, prNumber, token)
                  )
                : skipToken,
        queryKey: gitKeys.prChecks(
            authFingerprint,
            repoFullName ?? "",
            prNumber ?? 0
        ),
        refetchInterval: (query) =>
            query.state.data?.rollup === "pending" ? 15_000 : false,
    });
}

export function usePullRequestCommits(
    repoFullName: string | undefined,
    prNumber: number | undefined,
    token: null | string,
    enabled = true
) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        enabled:
            enabled &&
            canFetchPullRequestFiles({
                isGuest: guest,
                prNumber,
                repoFullName,
                token,
            }),
        queryFn:
            repoFullName && prNumber !== undefined
                ? gitQueryFunction(
                      { guest, token },
                      () =>
                          fetchFixturePullRequestCommits(
                              repoFullName,
                              prNumber
                          ),
                      (token) =>
                          fetchPullRequestCommits(repoFullName, prNumber, token)
                  )
                : skipToken,
        queryKey: gitKeys.prCommits(
            authFingerprint,
            repoFullName ?? "",
            prNumber ?? 0
        ),
        staleTime: GITHUB_COMMIT_STALE_TIME_MS,
    });
}

export function usePullRequestFiles(
    repoFullName: string | undefined,
    prNumber: number | undefined,
    token: null | string
) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        enabled: canFetchPullRequestFiles({
            isGuest: guest,
            prNumber,
            repoFullName,
            token,
        }),
        queryFn:
            repoFullName && prNumber !== undefined
                ? gitQueryFunction(
                      { guest, token },
                      () =>
                          fetchFixturePullRequestFiles(repoFullName, prNumber),
                      (token) =>
                          fetchPullRequestFiles(repoFullName, prNumber, token)
                  )
                : skipToken,
        queryKey: gitKeys.prFiles(
            authFingerprint,
            repoFullName ?? "",
            prNumber ?? 0
        ),
        staleTime: GITHUB_COMMIT_STALE_TIME_MS,
    });
}

/** Reviewer picker data — never fetched for guests (request-review is hidden). */
export function usePullRequestReviewerCandidates(
    repoFullName: string | undefined,
    prNumber: number | undefined,
    token: null | string,
    enabled = true
) {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    return useQuery({
        enabled: enabled && !guest,
        queryFn:
            token && repoFullName && prNumber !== undefined
                ? ({ signal }) =>
                      fetchPullRequestReviewerCandidates(
                          repoFullName,
                          prNumber,
                          token,
                          signal
                      )
                : skipToken,
        queryKey: gitKeys.prReviewers(
            authFingerprint,
            repoFullName ?? "",
            prNumber ?? 0
        ),
        staleTime: GITHUB_STALE_TIME_MS,
    });
}

/**
 * Every commit of a Task across its Repositories — smart commits by Task
 * key, branch commits and the manually linked commit — as one list tagged
 * with the Repository. Shares cache keys with the single-Repository hooks,
 * except branch commits: those carry the PR that stands in for a deleted
 * branch.
 */
export function useTaskCommits<R extends TaskCommitsRepository>({
    linkedCommitSha,
    repositories,
    taskKey,
    token,
}: TaskCommitsOptions<R>): {
    commits: RepositoryCommit<R>[];
    enabled: boolean;
    isError: boolean;
    isLoading: boolean;
    refetch: () => void;
} {
    const { user } = useAuth();
    const guest = isGuest();
    const authFingerprint = gitAuthFingerprint(user?.id);

    const repoFullNames = repositories.map((repository) => repository.fullName);
    const searchEnabled = canFetchTaskGitTab({
        isGuest: guest,
        repoFullName: repoFullNames[0],
        taskKey,
        token,
    });
    const search = useQuery({
        enabled: searchEnabled,
        queryFn: gitQueryFunction<Record<string, GitCommit[]>>(
            { guest, token },
            async () =>
                Object.fromEntries(
                    await Promise.all(
                        repoFullNames.map(
                            async (name) =>
                                [
                                    name,
                                    await fetchFixtureTaskKeyCommits(
                                        name,
                                        taskKey
                                    ),
                                ] as const
                        )
                    )
                ),
            (token) => searchCommitsByTaskKey(repoFullNames, taskKey, token)
        ),
        queryKey: gitKeys.taskKeyCommits(
            authFingerprint,
            repoFullNames,
            taskKey
        ),
        ...TASK_KEY_SEARCH_CACHE,
    });
    const perRepository = repositories.flatMap(
        (repository): RepositoryQuery[] => {
            const repoFullName = repository.fullName;
            const branchName = repository.branchName;
            const prNumber = repository.prNumber;
            const readBranch = branchName
                ? gitQueryFunction(
                      { guest, token },
                      () => fetchFixtureBranchCommits(repoFullName, branchName),
                      (token) =>
                          fetchLinkedBranchCommits(
                              repoFullName,
                              { branchName, prNumber },
                              token
                          )
                  )
                : skipToken;
            const readLinkedCommit = linkedCommitSha
                ? gitQueryFunction(
                      { guest, token },
                      async () => [
                          await fetchFixtureCommitBySha(
                              repoFullName,
                              linkedCommitSha
                          ),
                      ],
                      async (token) => [
                          await fetchCommitBySha(
                              repoFullName,
                              linkedCommitSha,
                              token
                          ),
                      ]
                  )
                : skipToken;
            return [
                {
                    queryFn: readBranch,
                    queryKey: gitKeys.linkedBranchCommits(
                        authFingerprint,
                        repoFullName,
                        branchName ?? "",
                        prNumber
                    ),
                    staleTime: GITHUB_STALE_TIME_MS,
                },
                {
                    queryFn: readLinkedCommit,
                    queryKey: gitKeys.linkedCommit(
                        authFingerprint,
                        repoFullName,
                        linkedCommitSha ?? ""
                    ),
                    // A 404 only means the commit lives in another Repository.
                    retry: false,
                    staleTime: GITHUB_COMMIT_STALE_TIME_MS,
                },
            ];
        }
    );

    const repositoryResults = useQueries({ queries: perRepository });
    const results = [search, ...repositoryResults];

    const sources = repositories.map((repository, index) => {
        const [branchCommits, linked] = repositoryResults.slice(
            index * 2,
            index * 2 + 2
        );
        return {
            commits: [
                ...(linked?.data ?? []),
                ...(search.data?.[repository.fullName] ?? []),
                ...(branchCommits?.data ?? []),
            ],
            repository,
        };
    });
    // The linked-commit lookup 404s in every Repository but one — not an error.
    const listResults = [
        search,
        ...repositoryResults.filter((_, index) => index % 2 === 0),
    ];

    return {
        commits: mergeRepositoryCommits(sources, linkedCommitSha),
        enabled:
            searchEnabled ||
            repositoryResults.some((result) => result.isEnabled),
        isError: listResults.some((result) => result.isError),
        isLoading: results.some((result) => result.isLoading),
        refetch: () => {
            // A skipped query has nothing to fetch: refetching it fails.
            for (const result of results) {
                if (result.isEnabled) void result.refetch();
            }
        },
    };
}

/**
 * How a Git query reads: the demo fixtures for a Guest, GitHub with the
 * viewer's token otherwise. With neither there is nothing to ask: skipped.
 */
function gitQueryFunction<T>(
    { guest, token }: { guest: boolean; token: null | string },
    readFixture: () => Promise<T>,
    readGitHub: (token: string) => Promise<T>
): GitQueryFunction<T> {
    if (guest) return readFixture;
    return token ? () => readGitHub(token) : skipToken;
}
