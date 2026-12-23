import { z } from "zod";

/**
 * The GitHub REST responses the Git tab reads, each naming only the fields the
 * app uses: zod objects drop the rest. Nullable and optional follow GitHub's
 * OpenAPI description (`@octokit/openapi-types`), so an answer GitHub
 * documents is not refused, with one exception: a PR's `state` must be `open`
 * or `closed` (the list endpoint documents a plain string), the two values the
 * app's type has. `githubFetch` checks every body against one.
 */

/** A commit's GitHub account: null when the email maps to none, `{}` per GitHub's docs. */
const commitAccount = z
    .object({
        avatar_url: z.string().optional(),
        login: z.string().optional(),
    })
    .nullable();

export const commitSchema = z.object({
    author: commitAccount,
    commit: z.object({
        author: z
            .object({
                date: z.string().optional(),
                name: z.string().optional(),
            })
            .nullable(),
        message: z.string(),
    }),
    html_url: z.string(),
    sha: z.string(),
});

const reviewer = z.object({
    avatar_url: z.string().nullish(),
    login: z.string(),
});

const requestedReviewers = z.array(reviewer).optional();

export const pullRequestSchema = z.object({
    base: z.object({ ref: z.string() }).optional(),
    body: z.string().nullable(),
    created_at: z.string(),
    draft: z.boolean().optional(),
    head: z.object({ ref: z.string() }),
    html_url: z.string(),
    mergeable: z.boolean().nullish(),
    merged_at: z.string().nullable(),
    number: z.number(),
    state: z.enum(["closed", "open"]),
    title: z.string(),
    updated_at: z.string(),
});

/** The pull read that resolves the head commit whose checks are shown. */
export const pullRequestHeadSchema = pullRequestSchema.extend({
    head: z.object({ ref: z.string(), sha: z.string() }),
});

export const pullRequestReviewersSchema = z.object({
    requested_reviewers: requestedReviewers,
    user: z.object({ login: z.string() }).nullish(),
});

export const requestedReviewersSchema = z.object({
    requested_reviewers: requestedReviewers,
});

export const collaboratorsSchema = z.array(reviewer);

const checkRun = z.object({
    completed_at: z.string().nullable(),
    conclusion: z.string().nullable(),
    details_url: z.string().nullable(),
    html_url: z.string().nullable(),
    id: z.number(),
    name: z.string(),
    started_at: z.string().nullable(),
    status: z.string(),
});

export const checkRunsSchema = z.object({
    check_runs: z.array(checkRun),
    total_count: z.number(),
});

export const prFileSchema = z.object({
    additions: z.number(),
    blob_url: z.string(),
    deletions: z.number(),
    filename: z.string(),
    patch: z.string().optional(),
    previous_filename: z.string().optional(),
    status: z.string(),
});

export const commitWithFilesSchema = z.object({
    files: z.array(prFileSchema).optional(),
});

export const reviewSchema = z.object({ id: z.number(), state: z.string() });

export const mergeResultSchema = z.object({
    merged: z.boolean(),
    message: z.string(),
    sha: z.string(),
});

export type RawCheckRun = z.infer<typeof checkRun>;
export type RawCommit = z.infer<typeof commitSchema>;
export type RawPrFile = z.infer<typeof prFileSchema>;
export type RawPullRequest = z.infer<typeof pullRequestSchema>;
export type RawReviewer = z.infer<typeof reviewer>;
