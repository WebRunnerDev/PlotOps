export const gitKeys = {
    all: ["git"] as const,
    commitFiles: (authFingerprint: string, repoFullName: string, sha: string) =>
        [
            ...gitKeys.all,
            "commit-files",
            authFingerprint,
            repoFullName,
            sha,
        ] as const,
    commits: (
        authFingerprint: string,
        repoFullName: string,
        branchName: string
    ) =>
        [
            ...gitKeys.all,
            "commits",
            authFingerprint,
            repoFullName,
            branchName,
        ] as const,
    /** Under `commits`: a deleted branch falls back to its PR's commits. */
    linkedBranchCommits: (
        authFingerprint: string,
        repoFullName: string,
        branchName: string,
        prNumber?: number
    ) =>
        [
            ...gitKeys.commits(authFingerprint, repoFullName, branchName),
            prNumber ?? null,
        ] as const,
    /** The Task's hand-linked commit, looked up in one Repository. */
    linkedCommit: (
        authFingerprint: string,
        repoFullName: string,
        sha: string
    ) =>
        [
            ...gitKeys.all,
            "linked-commit-list",
            authFingerprint,
            repoFullName,
            sha,
        ] as const,
    prChecks: (
        authFingerprint: string,
        repoFullName: string,
        prNumber: number
    ) =>
        [
            ...gitKeys.all,
            "pr-checks",
            authFingerprint,
            repoFullName,
            prNumber,
        ] as const,
    prCommits: (
        authFingerprint: string,
        repoFullName: string,
        prNumber: number
    ) =>
        [
            ...gitKeys.all,
            "pr-commits",
            authFingerprint,
            repoFullName,
            prNumber,
        ] as const,
    prFiles: (
        authFingerprint: string,
        repoFullName: string,
        prNumber: number
    ) =>
        [
            ...gitKeys.all,
            "pr-files",
            authFingerprint,
            repoFullName,
            prNumber,
        ] as const,
    prReviewers: (
        authFingerprint: string,
        repoFullName: string,
        prNumber: number
    ) =>
        [
            ...gitKeys.all,
            "pr-reviewers",
            authFingerprint,
            repoFullName,
            prNumber,
        ] as const,
    pullRequests: (
        authFingerprint: string,
        repoFullName: string,
        branchName: string
    ) =>
        [
            ...gitKeys.all,
            "pull-requests",
            authFingerprint,
            repoFullName,
            branchName,
        ] as const,
    /** One commit search over all of a Task's Repositories, in any order. */
    taskKeyCommits: (
        authFingerprint: string,
        repoFullNames: readonly string[],
        taskKey: string
    ) =>
        [
            ...gitKeys.all,
            "task-key-commits",
            authFingerprint,
            repoFullNames.toSorted(),
            taskKey,
        ] as const,
};

/** Stable cache scope for GitHub queries — never the raw token. */
export function gitAuthFingerprint(userId: null | string | undefined): string {
    return userId && userId.length > 0 ? userId : "anon";
}
