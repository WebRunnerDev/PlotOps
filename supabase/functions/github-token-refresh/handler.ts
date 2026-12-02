import { z } from "zod";

import type { DatabaseClient } from "../_shared/database-client.ts";
import type {
    RateLimiter,
    RateLimitRule,
} from "../_shared/postgres-rate-limit.ts";

import {
    corsHeadersFor,
    type CorsPolicy,
    preflightResponse,
} from "../_shared/cors.ts";
import {
    jsonResponse,
    parseJsonBody,
    readBodyText,
    withErrorBoundary,
} from "../_shared/http.ts";

export const REFRESH_MAX_BODY_BYTES = 1024;

/** A tab refreshes every ~8 h; the headroom covers many tabs and retries. */
export const REFRESH_USER_RULE: RateLimitRule = {
    limit: 30,
    windowSec: 3600,
};

const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
const GITHUB_USER_URL = "https://api.github.com/user";

export const refreshRequestSchema = z.object({
    /** GitHub App refresh token (`ghr_…`); used for this request only, never stored. */
    refreshToken: z
        .string()
        .min(1)
        .max(255)
        .regex(/^[\w-]+$/),
});

export type GithubTokenRefreshDeps = {
    /** GitHub App OAuth credentials; `null` until the App sign-in is set up. */
    app: { clientId: null | string; clientSecret: null | string };
    cors: CorsPolicy;
    /** Caller-scoped client (resolves the user); `null` when env is missing. */
    createUserClient: (authHeader: string) => DatabaseClient | null;
    fetchImpl?: typeof fetch;
    rateLimiter: RateLimiter;
};

export type RefreshResponse = {
    accessToken: string;
    /** Seconds until `accessToken` expires. */
    expiresIn: number;
    /** The rotated refresh token; the one sent in is now spent. */
    refreshToken: string;
};

const githubTokenSchema = z.object({
    access_token: z.string().min(1),
    expires_in: z.number().int().positive(),
    refresh_token: z.string().min(1),
});

const githubErrorSchema = z.object({ error: z.string() });

type CallerIdentity = { githubId: null | string; userId: string };

/**
 * `POST { refreshToken }` → a fresh GitHub App user access token (TASK-180).
 *
 * GitHub App user tokens expire after 8 h, and only a request carrying the
 * App's client secret can refresh them, so the browser cannot do it alone.
 * The refresh token itself stays in the browser session (`github-token.ts`);
 * this function adds the secret, rotates the pair and returns it.
 *
 * The new token must belong to the caller's own linked GitHub account
 * (`GET /user` id = the GitHub identity of the PlotOps user). A refresh token
 * taken from someone else is therefore useless to another PlotOps account:
 * it gets spent, and nothing comes back.
 */
export function createGithubTokenRefreshHandler(
    deps: GithubTokenRefreshDeps
): (request: Request) => Promise<Response> {
    const headersFor = (request: Request) =>
        corsHeadersFor(request.headers.get("Origin"), deps.cors);
    const fetchImpl = deps.fetchImpl ?? fetch;

    return withErrorBoundary(async (request) => {
        const corsHeaders = headersFor(request);
        const json = (body: unknown, status = 200) =>
            jsonResponse(body, status, corsHeaders);

        if (request.method === "OPTIONS") {
            return preflightResponse(request, deps.cors);
        }
        if (request.method !== "POST") {
            return json({ error: "method_not_allowed" }, 405);
        }

        const authHeader = request.headers.get("Authorization");
        if (!authHeader?.startsWith("Bearer ")) {
            return json({ error: "unauthorized" }, 401);
        }

        const rawBody = await readBodyText(request, REFRESH_MAX_BODY_BYTES);
        if (!rawBody.ok) {
            return json({ error: rawBody.error }, rawBody.status);
        }
        const body = parseJsonBody(rawBody.text, refreshRequestSchema);
        if (!body.ok) {
            return json({ error: body.error }, body.status);
        }

        const { clientId, clientSecret } = deps.app;
        if (!clientId || !clientSecret) {
            return json({ error: "not_configured" }, 503);
        }

        const userClient = deps.createUserClient(authHeader);
        if (!userClient) {
            console.error(JSON.stringify({ reason: "missing_supabase_env" }));
            return json({ error: "server_misconfigured" }, 500);
        }
        const caller = await resolveCaller(userClient);
        if (!caller) {
            return json({ error: "unauthorized" }, 401);
        }
        if (!caller.githubId) {
            return json({ error: "github_not_linked" }, 403);
        }

        const limit = await deps.rateLimiter.check(
            `github-token-refresh:user:${caller.userId}`,
            REFRESH_USER_RULE
        );
        if (!limit.allowed) {
            return json(
                { error: "rate_limited", retryAfterSec: limit.retryAfterSec },
                429
            );
        }

        const tokenResponse = await fetchImpl(GITHUB_TOKEN_URL, {
            body: new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: "refresh_token",
                refresh_token: body.data.refreshToken,
            }),
            headers: { Accept: "application/json" },
            method: "POST",
        });
        if (!tokenResponse.ok) {
            console.error(
                JSON.stringify({
                    reason: "github_token_endpoint_failed",
                    status: tokenResponse.status,
                })
            );
            return json({ error: "github_unavailable" }, 502);
        }
        const payload: unknown = await tokenResponse.json().catch(() => null);
        const token = githubTokenSchema.safeParse(payload);
        if (!token.success) {
            // GitHub answers 200 with `{ error: "bad_refresh_token" }` for an
            // expired, revoked or already spent refresh token.
            const githubError = githubErrorSchema.safeParse(payload);
            console.warn(
                JSON.stringify({
                    error: githubError.success
                        ? githubError.data.error
                        : "unexpected_payload",
                    reason: "refresh_rejected",
                })
            );
            return json({ error: "refresh_rejected" }, 401);
        }

        const githubId = await fetchGithubUserId(
            token.data.access_token,
            fetchImpl
        );
        if (githubId === null) {
            return json({ error: "github_unavailable" }, 502);
        }
        if (githubId !== caller.githubId) {
            console.warn(
                JSON.stringify({
                    reason: "github_account_mismatch",
                    userId: caller.userId,
                })
            );
            return json({ error: "github_account_mismatch" }, 403);
        }

        return json({
            accessToken: token.data.access_token,
            expiresIn: token.data.expires_in,
            refreshToken: token.data.refresh_token,
        } satisfies RefreshResponse);
    }, headersFor);
}

/** GitHub user id of the PlotOps user's linked GitHub identity, if any. */
export function githubIdFromIdentities(
    identities:
        | null
        | undefined
        | {
              id?: string;
              identity_data?: Record<string, unknown>;
              provider: string;
          }[]
): null | string {
    const identity = identities?.find((entry) => entry.provider === "github");
    if (!identity) return null;
    const data = identity.identity_data ?? {};
    for (const candidate of [data.provider_id, data.sub, identity.id]) {
        if (typeof candidate === "string" && candidate.length > 0) {
            return candidate;
        }
        if (typeof candidate === "number") return String(candidate);
    }
    return null;
}

async function fetchGithubUserId(
    accessToken: string,
    fetchImpl: typeof fetch
): Promise<null | string> {
    const response = await fetchImpl(GITHUB_USER_URL, {
        headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${accessToken}`,
            "X-GitHub-Api-Version": "2022-11-28",
        },
    });
    if (!response.ok) {
        console.error(
            JSON.stringify({
                reason: "github_user_lookup_failed",
                status: response.status,
            })
        );
        return null;
    }
    const user: unknown = await response.json().catch(() => null);
    const parsed = z.object({ id: z.number().int() }).safeParse(user);
    return parsed.success ? String(parsed.data.id) : null;
}

async function resolveCaller(
    userClient: DatabaseClient
): Promise<CallerIdentity | null> {
    const {
        data: { user },
        error,
    } = await userClient.auth.getUser();
    if (error || !user) return null;
    return {
        githubId: githubIdFromIdentities(user.identities),
        userId: user.id,
    };
}
