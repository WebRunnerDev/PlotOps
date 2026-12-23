import { z } from "zod";

import {
    checkRunsSchema,
    collaboratorsSchema,
    commitSchema,
    commitWithFilesSchema,
    mergeResultSchema,
    prFileSchema,
    pullRequestHeadSchema,
    pullRequestReviewersSchema,
    pullRequestSchema,
    type RawCheckRun,
    type RawCommit,
    type RawPrFile,
    type RawPullRequest,
    type RawReviewer,
    requestedReviewersSchema,
    reviewSchema,
} from "@/features/git-integration/api/github-git-schemas";
import { readGitHubResponse } from "@/features/git-integration/api/read-github-response";
import { mapCheckRollup } from "@/features/git-integration/lib/map-check-rollup";

const GITHUB_API = "https://api.github.com";
const PR_CHECKS_PAGE_SIZE = 100;
const PR_CHECKS_MAX_PAGES = 5;
const PR_COMMITS_PAGE_SIZE = 100;
const PR_COMMITS_MAX_PAGES = 10;
const PR_FILES_PAGE_SIZE = 100;
const PR_FILES_MAX_PAGES = 30;
const REVIEWER_CANDIDATES_PAGE_SIZE = 100;
const REVIEWER_CANDIDATES_MAX_PAGES = 3;

const GITHUB_HEADERS = (token: string) => ({
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
});

export type ApprovePrErrorKind = "own_pr" | GitHubWriteErrorKind;

export type ApprovePullRequestInput = {
    body?: string;
    prNumber: number;
    repoFullName: string;
    token: string;
};

export type ApprovePullRequestResult = {
    id: number;
    state: string;
};

export type ClosePullRequestInput = {
    prNumber: number;
    repoFullName: string;
    token: string;
};

export type CreatePullRequestInput = {
    base: string;
    body?: string;
    draft?: boolean;
    head: string;
    repoFullName: string;
    title: string;
    token: string;
};

export type GitCheckConclusion =
    | "action_required"
    | "cancelled"
    | "failure"
    | "neutral"
    | "skipped"
    | "success"
    | "timed_out";

export type GitCheckRollup = "failure" | "neutral" | "pending" | "success";

export type GitCheckRun = {
    completedAt: null | string;
    conclusion: GitCheckConclusion | null;
    detailsUrl: null | string;
    htmlUrl: null | string;
    id: number;
    name: string;
    startedAt: null | string;
    status: GitCheckStatus;
};

export type GitCheckStatus =
    | "completed"
    | "in_progress"
    | "pending"
    | "queued"
    | "requested"
    | "waiting";

export type GitCommit = {
    author: {
        avatar_url: null | string;
        date: null | string;
        login: null | string;
        name: null | string;
    };
    message: string;
    sha: string;
    url: string;
};

export type GitHubReviewer = {
    avatar_url: null | string;
    login: string;
};

export type GitHubWriteErrorKind =
    | "auth"
    | "conflict"
    | "forbidden"
    | "not_found"
    | "rate_limit"
    | "unknown"
    | "validation";

export type GitMergeMethod = "merge" | "rebase" | "squash";

export type GitPrFile = {
    additions: number;
    blob_url: string;
    deletions: number;
    filename: string;
    patch: string | undefined;
    previous_filename: string | undefined;
    status: string;
};

export type GitPullRequest = {
    /** Branch the PR merges into; undefined when GitHub's payload lacks it. */
    base_ref?: string;
    body: null | string;
    created_at: string;
    draft: boolean;
    head_ref: string;
    /** Null while GitHub is still computing mergeability. */
    mergeable: boolean | null;
    merged_at: null | string;
    number: number;
    state: "closed" | "open";
    title: string;
    updated_at: string;
    url: string;
};

export type LivePullRequestState = {
    baseRef: string | undefined;
    state: "closed" | "merged" | "open";
};

export type MergeOpenPullRequestResult =
    | { baseRef: string | undefined; outcome: "already_merged" }
    | { baseRef: string | undefined; outcome: "merged"; sha: string }
    | { outcome: "closed" };

export type MergePullRequestInput = {
    commitTitle?: string;
    mergeMethod: GitMergeMethod;
    prNumber: number;
    repoFullName: string;
    token: string;
};

export type MergePullRequestResult = {
    merged: boolean;
    message: string;
    sha: string;
};

export type PullRequestChecksResult = {
    checks: GitCheckRun[];
    /**
     * GitHub's PR state at fetch time, from the same pull read that resolves
     * the head sha. The Git link's stored `pr_state` can lag behind it.
     */
    pr: LivePullRequestState;
    rollup: GitCheckRollup;
    sha: string;
    /** True when GitHub still had more pages after `PR_CHECKS_MAX_PAGES`. */
    truncated: boolean;
};

export type PullRequestCommitsResult = {
    commits: GitCommit[];
    /** True when GitHub still had more pages after `PR_COMMITS_MAX_PAGES`. */
    truncated: boolean;
};

export type PullRequestFilesResult = {
    files: GitPrFile[];
    /** True when GitHub still had more pages after `PR_FILES_MAX_PAGES`. */
    truncated: boolean;
};

export type PullRequestReviewerCandidatesResult = {
    /** PR author login — GitHub refuses a review request from the author. */
    authorLogin: null | string;
    candidates: GitHubReviewer[];
    /**
     * True when GitHub would not list collaborators for this token (needs push
     * access). Reviewers can still be requested by typing a login.
     */
    listUnavailable: boolean;
    /** Logins that already have a pending review request on this PR. */
    requestedLogins: string[];
};

export type ReopenPullRequestInput = {
    prNumber: number;
    repoFullName: string;
    token: string;
};

export type RequestPullRequestReviewersInput = {
    prNumber: number;
    repoFullName: string;
    reviewers: string[];
    token: string;
};

export type RequestPullRequestReviewersResult = {
    requestedLogins: string[];
};

export type RequestReviewErrorKind =
    "author" | "invalid_reviewer" | GitHubWriteErrorKind;

type GithubFetchOptions = {
    body?: unknown;
    method?: string;
    parameters?: Record<string, string>;
    signal?: AbortSignal;
};

export class GitHubApiError extends Error {
    /** GitHub's own `message` (plus any `errors[]` text) from the error body. */
    readonly detail: string | undefined;
    readonly status: number;

    constructor(status: number, path: string, detail?: string) {
        super(`GitHub API ${status}: ${path}`);
        this.name = "GitHubApiError";
        this.status = status;
        this.detail = detail;
    }
}

/**
 * Approve failures: GitHub answers 422 for an author approving their own PR
 * regardless of branch protection — only its `errors[]` text says so.
 */
export function approvePrErrorKind(error: unknown): ApprovePrErrorKind {
    if (
        isGitHubApiError(error) &&
        error.status === 422 &&
        (error.detail?.toLowerCase() ?? "").includes("own pull request")
    ) {
        return "own_pr";
    }

    return gitHubWriteErrorKind(error);
}

/** Submit an APPROVE review on an open PR (GitHub enforces own-PR / review rules). */
export async function approvePullRequest(
    input: ApprovePullRequestInput
): Promise<ApprovePullRequestResult> {
    return githubFetch(
        `/repos/${input.repoFullName}/pulls/${input.prNumber}/reviews`,
        input.token,
        reviewSchema,
        {
            body: {
                ...(input.body === undefined ? {} : { body: input.body }),
                event: "APPROVE",
            },
            method: "POST",
        }
    );
}

/** Close an open PR without merging. */
export async function closePullRequest(
    input: ClosePullRequestInput
): Promise<GitPullRequest> {
    const pr = await githubFetch(
        `/repos/${input.repoFullName}/pulls/${input.prNumber}`,
        input.token,
        pullRequestSchema,
        {
            body: { state: "closed" },
            method: "PATCH",
        }
    );

    return mapPullRequest(pr);
}

/** Open a PR: `head` into `base`. */
export async function createPullRequest(
    input: CreatePullRequestInput
): Promise<GitPullRequest> {
    const pr = await githubFetch(
        `/repos/${input.repoFullName}/pulls`,
        input.token,
        pullRequestSchema,
        {
            body: {
                base: input.base,
                ...(input.body === undefined ? {} : { body: input.body }),
                draft: input.draft ?? false,
                head: input.head,
                title: input.title,
            },
            method: "POST",
        }
    );

    return mapPullRequest(pr);
}

/** Last N commits on a branch (default 20). */
export async function fetchBranchCommits(
    repoFullName: string,
    branchName: string,
    token: string,
    perPage = 20
): Promise<GitCommit[]> {
    const raw = await githubFetch(
        `/repos/${repoFullName}/commits`,
        token,
        z.array(commitSchema),
        { parameters: { per_page: String(perPage), sha: branchName } }
    );

    return raw.map((commit) => mapCommit(commit));
}

/** All PRs (open + closed) where head branch matches. */
export async function fetchBranchPullRequests(
    repoFullName: string,
    branchName: string,
    token: string
): Promise<GitPullRequest[]> {
    const [owner] = repoFullName.split("/");
    const raw = await githubFetch(
        `/repos/${repoFullName}/pulls`,
        token,
        z.array(pullRequestSchema),
        {
            parameters: {
                head: `${owner}:${branchName}`,
                per_page: "10",
                state: "all",
            },
        }
    );

    return raw.map((pr) => mapPullRequest(pr));
}

/** Single commit by SHA (full or abbreviated). */
export async function fetchCommitBySha(
    repoFullName: string,
    sha: string,
    token: string,
    signal?: AbortSignal
): Promise<GitCommit> {
    const raw = await githubFetch(
        `/repos/${repoFullName}/commits/${encodeURIComponent(sha)}`,
        token,
        commitSchema,
        { signal }
    );

    return mapCommit(raw);
}

/** Changed files (with patches) for a single commit. */
export async function fetchCommitFiles(
    repoFullName: string,
    sha: string,
    token: string,
    signal?: AbortSignal
): Promise<PullRequestFilesResult> {
    const raw = await githubFetch(
        `/repos/${repoFullName}/commits/${encodeURIComponent(sha)}`,
        token,
        commitWithFilesSchema,
        { signal }
    );

    return {
        files: (raw.files ?? []).map((file) => mapPrFile(file)),
        truncated: false,
    };
}

/**
 * Commits of a Task's linked branch. GitHub deletes a PR's head branch after
 * merge and then answers list-commits with 404, so a gone branch falls back to
 * its PR's commits, or to none when the link has no PR.
 */
export async function fetchLinkedBranchCommits(
    repoFullName: string,
    link: { branchName: string; prNumber: number | undefined },
    token: string
): Promise<GitCommit[]> {
    try {
        return await fetchBranchCommits(repoFullName, link.branchName, token);
    } catch (error) {
        if (!isGitHubApiError(error) || error.status !== 404) throw error;
    }
    if (link.prNumber === undefined) return [];

    const { commits } = await fetchPullRequestCommits(
        repoFullName,
        link.prNumber,
        token
    );
    return commits;
}

/** Single pull request by number. */
export async function fetchPullRequest(
    repoFullName: string,
    prNumber: number,
    token: string,
    signal?: AbortSignal
): Promise<GitPullRequest> {
    const pr = await githubFetch(
        `/repos/${repoFullName}/pulls/${prNumber}`,
        token,
        pullRequestSchema,
        { signal }
    );

    return mapPullRequest(pr);
}

/**
 * Check runs for a PR head commit (Actions + app/agent checks).
 * Resolves `head.sha` from the pull, then paginates check-runs.
 */
export async function fetchPullRequestChecks(
    repoFullName: string,
    prNumber: number,
    token: string,
    signal?: AbortSignal
): Promise<PullRequestChecksResult> {
    const pr = await githubFetch(
        `/repos/${repoFullName}/pulls/${prNumber}`,
        token,
        pullRequestHeadSchema,
        { signal }
    );
    const sha = pr.head.sha;
    const checks: GitCheckRun[] = [];
    let truncated = false;

    for (let page = 1; page <= PR_CHECKS_MAX_PAGES; page += 1) {
        const raw = await githubFetch(
            `/repos/${repoFullName}/commits/${encodeURIComponent(sha)}/check-runs`,
            token,
            checkRunsSchema,
            {
                parameters: {
                    page: String(page),
                    per_page: String(PR_CHECKS_PAGE_SIZE),
                },
                signal,
            }
        );

        for (const run of raw.check_runs) {
            checks.push(mapCheckRun(run));
        }

        if (checks.length >= raw.total_count) break;
        if (raw.check_runs.length < PR_CHECKS_PAGE_SIZE) break;
        if (page === PR_CHECKS_MAX_PAGES) {
            truncated = true;
        }
    }

    return {
        checks,
        pr: livePullRequestState(mapPullRequest(pr)),
        rollup: mapCheckRollup(checks),
        sha,
        truncated,
    };
}

/** Commits on a pull request — paginated. */
export async function fetchPullRequestCommits(
    repoFullName: string,
    prNumber: number,
    token: string
): Promise<PullRequestCommitsResult> {
    const commits: GitCommit[] = [];
    let truncated = false;
    for (let page = 1; page <= PR_COMMITS_MAX_PAGES; page += 1) {
        const raw = await githubFetch(
            `/repos/${repoFullName}/pulls/${prNumber}/commits`,
            token,
            z.array(commitSchema),
            {
                parameters: {
                    page: String(page),
                    per_page: String(PR_COMMITS_PAGE_SIZE),
                },
            }
        );

        for (const commit of raw) {
            commits.push(mapCommit(commit));
        }

        if (raw.length < PR_COMMITS_PAGE_SIZE) break;
        if (page === PR_COMMITS_MAX_PAGES) {
            truncated = true;
        }
    }

    return { commits, truncated };
}

/** Changed files (with unified diff patches) for a PR — paginated. */
export async function fetchPullRequestFiles(
    repoFullName: string,
    prNumber: number,
    token: string
): Promise<PullRequestFilesResult> {
    const files: GitPrFile[] = [];
    let truncated = false;
    for (let page = 1; page <= PR_FILES_MAX_PAGES; page += 1) {
        const raw = await githubFetch(
            `/repos/${repoFullName}/pulls/${prNumber}/files`,
            token,
            z.array(prFileSchema),
            {
                parameters: {
                    page: String(page),
                    per_page: String(PR_FILES_PAGE_SIZE),
                },
            }
        );

        for (const f of raw) {
            files.push(mapPrFile(f));
        }

        if (raw.length < PR_FILES_PAGE_SIZE) break;
        if (page === PR_FILES_MAX_PAGES) {
            truncated = true;
        }
    }

    return { files, truncated };
}

/**
 * Who can be asked to review a PR: repo collaborators, plus the PR's author and
 * already-requested logins so the picker can rule those out up front.
 */
export async function fetchPullRequestReviewerCandidates(
    repoFullName: string,
    prNumber: number,
    token: string,
    signal?: AbortSignal
): Promise<PullRequestReviewerCandidatesResult> {
    const pr = await githubFetch(
        `/repos/${repoFullName}/pulls/${prNumber}`,
        token,
        pullRequestReviewersSchema,
        { signal }
    );
    const candidates: GitHubReviewer[] = [];
    let listUnavailable = false;

    try {
        for (let page = 1; page <= REVIEWER_CANDIDATES_MAX_PAGES; page += 1) {
            const raw = await githubFetch(
                `/repos/${repoFullName}/collaborators`,
                token,
                collaboratorsSchema,
                {
                    parameters: {
                        page: String(page),
                        per_page: String(REVIEWER_CANDIDATES_PAGE_SIZE),
                    },
                    signal,
                }
            );

            for (const collaborator of raw) {
                candidates.push(mapReviewer(collaborator));
            }

            if (raw.length < REVIEWER_CANDIDATES_PAGE_SIZE) break;
        }
    } catch (error) {
        // Listing collaborators needs push access; requesting may still work.
        if (
            !isGitHubApiError(error) ||
            (error.status !== 403 && error.status !== 404)
        ) {
            throw error;
        }
        listUnavailable = true;
    }

    return {
        authorLogin: pr.user?.login ?? null,
        candidates,
        listUnavailable,
        requestedLogins: (pr.requested_reviewers ?? []).map(
            (reviewer) => reviewer.login
        ),
    };
}

/**
 * One GitHub REST call, its body checked against `schema`: an answer of
 * another shape throws `GitHubUnexpectedResponseError`. A 204 is checked as
 * no body, so a call that expects one passes `z.undefined()`.
 */
export async function githubFetch<Schema extends z.ZodType>(
    path: string,
    token: string,
    schema: Schema,
    options?: GithubFetchOptions
): Promise<z.output<Schema>> {
    const url = new URL(`${GITHUB_API}${path}`);
    if (options?.parameters) {
        for (const [key, value] of Object.entries(options.parameters)) {
            url.searchParams.set(key, value);
        }
    }

    const method = options?.method ?? "GET";
    const headers: Record<string, string> = { ...GITHUB_HEADERS(token) };
    let body: string | undefined;
    if (options?.body !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(options.body);
    }

    const response = await fetch(url.toString(), {
        body,
        headers,
        method,
        signal: options?.signal,
    });

    if (!response.ok) {
        throw new GitHubApiError(
            response.status,
            path,
            await readGithubErrorDetail(response)
        );
    }

    return readGitHubResponse(response, path, schema);
}

export function gitHubWriteErrorKind(error: unknown): GitHubWriteErrorKind {
    if (!isGitHubApiError(error)) return "unknown";
    switch (error.status) {
        case 401: {
            return "auth";
        }
        case 403: {
            return "forbidden";
        }
        case 404: {
            return "not_found";
        }
        case 405:
        case 409: {
            return "conflict";
        }
        case 422: {
            return "validation";
        }
        case 429: {
            return "rate_limit";
        }
        default: {
            return "unknown";
        }
    }
}

export function isGitHubApiError(error: unknown): error is GitHubApiError {
    return error instanceof GitHubApiError;
}

/** Open / closed / merged as GitHub has it now (merged is closed + merged_at). */
export function livePullRequestState(pr: GitPullRequest): LivePullRequestState {
    return {
        baseRef: pr.base_ref,
        state: pr.merged_at ? "merged" : pr.state,
    };
}

export function mapCommit(raw: RawCommit): GitCommit {
    return {
        author: {
            avatar_url: raw.author?.avatar_url ?? null,
            date: raw.commit.author?.date ?? null,
            login: raw.author?.login ?? null,
            name: raw.commit.author?.name ?? null,
        },
        message: raw.commit.message.split("\n")[0] ?? raw.commit.message,
        sha: raw.sha,
        url: raw.html_url,
    };
}

/**
 * Merge only when GitHub still shows the PR open. The Git link's stored
 * `open` can be stale (merged outside PlotOps, missed webhook, merged into a
 * non-Base branch), so a re-click must report "already merged", not success.
 * A `merged: false` answer is a failure, not a merge.
 */
export async function mergeOpenPullRequest(
    input: MergePullRequestInput
): Promise<MergeOpenPullRequestResult> {
    const live = await fetchPullRequest(
        input.repoFullName,
        input.prNumber,
        input.token
    );
    if (live.merged_at) {
        return { baseRef: live.base_ref, outcome: "already_merged" };
    }
    if (live.state !== "open") return { outcome: "closed" };

    const result = await mergePullRequest(input);
    if (!result.merged) {
        throw new GitHubApiError(
            405,
            `/repos/${input.repoFullName}/pulls/${input.prNumber}/merge`,
            result.message
        );
    }
    return { baseRef: live.base_ref, outcome: "merged", sha: result.sha };
}

/** Merge an open PR (GitHub enforces mergeability / branch protection). */
export async function mergePullRequest(
    input: MergePullRequestInput
): Promise<MergePullRequestResult> {
    return githubFetch(
        `/repos/${input.repoFullName}/pulls/${input.prNumber}/merge`,
        input.token,
        mergeResultSchema,
        {
            body: {
                ...(input.commitTitle === undefined
                    ? {}
                    : { commit_title: input.commitTitle }),
                merge_method: input.mergeMethod,
            },
            method: "PUT",
        }
    );
}

/** Reopen a closed, unmerged PR (GitHub rejects merged PRs / deleted heads). */
export async function reopenPullRequest(
    input: ReopenPullRequestInput
): Promise<GitPullRequest> {
    const pr = await githubFetch(
        `/repos/${input.repoFullName}/pulls/${input.prNumber}`,
        input.token,
        pullRequestSchema,
        {
            body: { state: "open" },
            method: "PATCH",
        }
    );

    return mapPullRequest(pr);
}

/** Request review from GitHub users on an open PR (GitHub enforces who is eligible). */
export async function requestPullRequestReviewers(
    input: RequestPullRequestReviewersInput
): Promise<RequestPullRequestReviewersResult> {
    const pr = await githubFetch(
        `/repos/${input.repoFullName}/pulls/${input.prNumber}/requested_reviewers`,
        input.token,
        requestedReviewersSchema,
        {
            body: { reviewers: input.reviewers },
            method: "POST",
        }
    );

    return {
        requestedLogins: (pr.requested_reviewers ?? []).map(
            (reviewer) => reviewer.login
        ),
    };
}

/**
 * Request-review failures, split finer than `gitHubWriteErrorKind`: GitHub
 * answers 422 for both a non-collaborator and the PR author, and reports rate
 * limits as 403 — only its message tells them apart.
 */
export function requestReviewErrorKind(error: unknown): RequestReviewErrorKind {
    if (!isGitHubApiError(error)) return "unknown";
    const detail = error.detail?.toLowerCase() ?? "";

    if (error.status === 403 && detail.includes("rate limit")) {
        return "rate_limit";
    }
    if (error.status === 422) {
        return detail.includes("author") ? "author" : "invalid_reviewer";
    }

    return gitHubWriteErrorKind(error);
}

function mapCheckConclusion(value: null | string): GitCheckConclusion | null {
    if (value == undefined) return null;
    switch (value) {
        case "action_required":
        case "cancelled":
        case "failure":
        case "neutral":
        case "skipped":
        case "success":
        case "timed_out": {
            return value;
        }
        default: {
            return "neutral";
        }
    }
}

function mapCheckRun(raw: RawCheckRun): GitCheckRun {
    return {
        completedAt: raw.completed_at,
        conclusion: mapCheckConclusion(raw.conclusion),
        detailsUrl: raw.details_url,
        htmlUrl: raw.html_url,
        id: raw.id,
        name: raw.name,
        startedAt: raw.started_at,
        status: mapCheckStatus(raw.status),
    };
}

function mapCheckStatus(value: string): GitCheckStatus {
    switch (value) {
        case "completed":
        case "in_progress":
        case "pending":
        case "queued":
        case "requested":
        case "waiting": {
            return value;
        }
        default: {
            return "queued";
        }
    }
}

function mapPrFile(raw: RawPrFile): GitPrFile {
    return {
        additions: raw.additions,
        blob_url: raw.blob_url,
        deletions: raw.deletions,
        filename: raw.filename,
        patch: raw.patch,
        previous_filename: raw.previous_filename,
        status: raw.status,
    };
}

function mapPullRequest(pr: RawPullRequest): GitPullRequest {
    return {
        base_ref: pr.base?.ref,
        body: pr.body,
        created_at: pr.created_at,
        draft: pr.draft ?? false,
        head_ref: pr.head.ref,
        mergeable: pr.mergeable ?? null,
        merged_at: pr.merged_at,
        number: pr.number,
        state: pr.state,
        title: pr.title,
        updated_at: pr.updated_at,
        url: pr.html_url,
    };
}

function mapReviewer(raw: RawReviewer): GitHubReviewer {
    return {
        avatar_url: raw.avatar_url ?? null,
        login: raw.login,
    };
}

async function readGithubErrorDetail(
    response: Response
): Promise<string | undefined> {
    try {
        const payload = (await response.json()) as {
            errors?: unknown;
            message?: unknown;
        };
        const parts: string[] = [];
        if (typeof payload.message === "string") parts.push(payload.message);
        // 422 bodies put the real reason in `errors[]` (strings or objects).
        if (Array.isArray(payload.errors)) {
            for (const entry of payload.errors as unknown[]) {
                if (typeof entry === "string") {
                    parts.push(entry);
                } else if (
                    entry &&
                    typeof entry === "object" &&
                    "message" in entry &&
                    typeof entry.message === "string"
                ) {
                    parts.push(entry.message);
                }
            }
        }
        return parts.length > 0 ? parts.join(" — ") : undefined;
    } catch {
        return undefined;
    }
}

export { mapCheckRollup } from "@/features/git-integration/lib/map-check-rollup";
