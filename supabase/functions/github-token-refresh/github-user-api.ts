import { z } from "zod";

const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
const GITHUB_USER_URL = "https://api.github.com/user";

/** Well under `REFRESH_LEASE_MS`: a hung call must end before the claim does. */
const GITHUB_TIMEOUT_MS = 10_000;

/** GitHub's answer for an expired, revoked or already spent refresh token. */
const BAD_REFRESH_TOKEN = "bad_refresh_token";

const githubTokenSchema = z.object({
    access_token: z.string().min(1),
    expires_in: z.number().int().positive(),
    refresh_token: z.string().min(1),
});

const githubErrorSchema = z.object({ error: z.string() });
const githubUserSchema = z.object({ id: z.number().int() });

export type GithubAppCredentials = { clientId: string; clientSecret: string };

export type RefreshOutcome =
    | {
          accessToken: string;
          expiresInSec: number;
          refreshToken: string;
          status: "refreshed";
      }
    | { status: "rejected" }
    | { status: "unavailable" };

export type UserLookup =
    { githubId: string; status: "ok" } | { status: "refused" | "unavailable" };

/** Whose access token this is. `refused` only when GitHub answers 401. */
export async function fetchGithubUser(
    accessToken: string,
    fetchImpl: typeof fetch
): Promise<UserLookup> {
    try {
        const response = await fetchImpl(GITHUB_USER_URL, {
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${accessToken}`,
                "X-GitHub-Api-Version": "2022-11-28",
            },
            signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        });
        if (response.status === 401) return { status: "refused" };
        if (!response.ok) {
            logFailure("github_user_lookup_failed", String(response.status));
            return { status: "unavailable" };
        }
        const user = githubUserSchema.parse(await response.json());
        return { githubId: String(user.id), status: "ok" };
    } catch (error) {
        logFailure("github_user_lookup_failed", errorName(error));
        return { status: "unavailable" };
    }
}

/**
 * Trade a refresh token for a new pair. On success the old refresh token and
 * the old access token are dead. `rejected` only when GitHub says the refresh
 * token itself is bad; any other refusal (wrong client secret, an outage) says
 * nothing about the stored pair.
 */
export async function refreshGithubToken(
    refreshToken: string,
    app: GithubAppCredentials,
    fetchImpl: typeof fetch
): Promise<RefreshOutcome> {
    try {
        const response = await fetchImpl(GITHUB_TOKEN_URL, {
            body: new URLSearchParams({
                client_id: app.clientId,
                client_secret: app.clientSecret,
                grant_type: "refresh_token",
                refresh_token: refreshToken,
            }),
            headers: { Accept: "application/json" },
            method: "POST",
            signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        });
        if (!response.ok) {
            logFailure("github_token_endpoint_failed", String(response.status));
            return { status: "unavailable" };
        }
        // Errors come with status 200 too: `{ error: "bad_refresh_token" }`.
        const payload: unknown = await response.json();
        const token = githubTokenSchema.safeParse(payload);
        if (token.success) {
            return {
                accessToken: token.data.access_token,
                expiresInSec: token.data.expires_in,
                refreshToken: token.data.refresh_token,
                status: "refreshed",
            };
        }
        const refusal = githubErrorSchema.safeParse(payload);
        const code = refusal.success
            ? refusal.data.error
            : "unexpected_payload";
        if (code === BAD_REFRESH_TOKEN) return { status: "rejected" };
        logFailure("github_token_endpoint_failed", code);
        return { status: "unavailable" };
    } catch (error) {
        logFailure("github_token_endpoint_failed", errorName(error));
        return { status: "unavailable" };
    }
}

/** The name only: a message may quote the response, which holds tokens. */
function errorName(error: unknown): string {
    return error instanceof Error ? error.name : "unknown";
}

function logFailure(reason: string, detail: string) {
    console.error(JSON.stringify({ detail, reason }));
}
