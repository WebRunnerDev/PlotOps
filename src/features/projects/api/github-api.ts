import { z } from "zod";

import type {
    GitHubRepo,
    RepoCollaborator,
} from "@/features/projects/model/types";

import { GitHubApiError, readGitHubResponse } from "@/features/git-integration";

const GITHUB_API = "https://api.github.com";

/**
 * The fields read from GitHub's answers; nullable and optional follow its
 * OpenAPI description, so a documented answer is never refused.
 */
const collaboratorsSchema = z.array(
    z.object({
        avatar_url: z.string().optional(),
        email: z.string().nullish(),
        id: z.number(),
        login: z.string(),
    })
);

const reposSchema = z.array(
    z.object({
        default_branch: z.string(),
        description: z.string().nullable(),
        full_name: z.string(),
        html_url: z.string(),
        id: z.number(),
        name: z.string(),
        owner: z.object({ avatar_url: z.string(), login: z.string() }),
        private: z.boolean(),
    }) satisfies z.ZodType<GitHubRepo>
);

const userSchema = z.object({ email: z.string().nullish() });

const REPO_QUERY = new URLSearchParams({
    affiliation: "owner,collaborator,organization_member",
    per_page: "100",
    sort: "updated",
    visibility: "all",
});

export class GitHubMissingRepoScopeError extends Error {
    constructor() {
        super("GitHub token is missing the repo scope");
        this.name = "GitHubMissingRepoScopeError";
    }
}

export async function fetchRepoCollaborators(
    owner: string,
    repo: string,
    accessToken: string
): Promise<RepoCollaborator[]> {
    const collaborators: RepoCollaborator[] = [];
    const seenIds = new Set<number>();
    let page = 1;

    while (page <= 5) {
        const query = new URLSearchParams({
            affiliation: "all",
            page: String(page),
            per_page: "100",
        });

        const response = await fetch(
            `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/collaborators?${query.toString()}`,
            {
                headers: githubHeaders(accessToken),
            }
        );

        const path = `/repos/${owner}/${repo}/collaborators`;
        if (!response.ok) {
            throw new GitHubApiError(response.status, path);
        }

        const batch = await readGitHubResponse(
            response,
            path,
            collaboratorsSchema
        );

        for (const item of batch) {
            if (seenIds.has(item.id)) continue;
            seenIds.add(item.id);
            collaborators.push({
                avatarUrl: item.avatar_url ?? "",
                email: normalizeOptionalEmail(item.email),
                id: item.id,
                login: item.login,
            });
        }

        if (batch.length < 100) break;
        page += 1;
    }

    await Promise.all(
        collaborators.map(async (collaborator, index) => {
            if (collaborator.email) return;
            const email = await fetchPublicUserEmail(
                collaborator.login,
                accessToken
            );
            if (email) {
                collaborators[index] = { ...collaborator, email };
            }
        })
    );

    return collaborators;
}

export async function fetchUserRepos(
    accessToken: string
): Promise<GitHubRepo[]> {
    const repos: GitHubRepo[] = [];
    const seenRepoIds = new Set<number>();
    let page = 1;

    while (page <= 5) {
        const query = new URLSearchParams(REPO_QUERY);
        query.set("page", String(page));

        const response = await fetch(
            `${GITHUB_API}/user/repos?${query.toString()}`,
            {
                headers: githubHeaders(accessToken),
            }
        );

        if (!response.ok) {
            throw new GitHubApiError(response.status, "/user/repos");
        }

        if (page === 1) {
            const scopes = parseOAuthScopes(
                response.headers.get("x-oauth-scopes")
            );

            if (scopes.length > 0) {
                assertRepoScope(scopes);
            }
        }

        const batch = await readGitHubResponse(
            response,
            "/user/repos",
            reposSchema
        );

        for (const repo of batch) {
            if (seenRepoIds.has(repo.id)) continue;
            seenRepoIds.add(repo.id);
            repos.push(repo);
        }

        if (batch.length < 100) break;
        page += 1;
    }

    return repos;
}

function assertRepoScope(scopes: string[]) {
    const hasRepoScope = scopes.some(
        (scope) => scope === "repo" || scope.startsWith("repo:")
    );

    if (!hasRepoScope) {
        throw new GitHubMissingRepoScopeError();
    }
}

async function fetchPublicUserEmail(
    login: string,
    accessToken: string
): Promise<null | string> {
    const response = await fetch(
        `${GITHUB_API}/users/${encodeURIComponent(login)}`,
        { headers: githubHeaders(accessToken) }
    );
    if (!response.ok) return null;
    // Best effort, as a failed request: a body of another shape is no email.
    const user = userSchema.safeParse(await response.json().catch(() => null));
    return user.success ? normalizeOptionalEmail(user.data.email) : null;
}

function githubHeaders(accessToken: string) {
    return {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
    };
}

function normalizeOptionalEmail(
    email: null | string | undefined
): null | string {
    const trimmed = email?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
}

function parseOAuthScopes(headerValue: null | string): string[] {
    if (!headerValue) return [];

    return headerValue
        .split(",")
        .map((scope) => scope.trim())
        .filter(Boolean);
}
