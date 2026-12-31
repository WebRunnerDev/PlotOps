import { z } from "zod";

import type { DatabaseClient } from "../_shared/database-client.ts";
import type {
    RateLimiter,
    RateLimitRule,
} from "../_shared/postgres-rate-limit.ts";
import type { TokenCipher } from "./token-cipher.ts";
import type { TokenStore } from "./token-store.ts";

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
import { fetchGithubUser } from "./github-user-api.ts";
import { currentAccessToken } from "./stored-access-token.ts";

const MAX_BODY_BYTES = 2048;

/** A tab asks at start and every ~8 h; the headroom covers tabs and retries. */
const GET_USER_RULE: RateLimitRule = { limit: 120, windowSec: 3600 };
/** Counted apart, so restoring in many tabs never blocks a fresh sign-in. */
const SAVE_USER_RULE: RateLimitRule = { limit: 30, windowSec: 3600 };

/** GitHub App user access tokens live 8 h. */
const ACCESS_TOKEN_MAX_LIFETIME_SEC = 8 * 60 * 60;

const tokenSchema = z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\w-]+$/);

const requestSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("get"),
        /** The token GitHub just answered 401 to, if that is why we are asked. */
        refusedToken: tokenSchema.optional(),
    }),
    z.object({
        accessToken: tokenSchema,
        action: z.literal("save"),
        /** Seconds the access token has left. */
        expiresIn: z.number().int().min(0).max(ACCESS_TOKEN_MAX_LIFETIME_SEC),
        refreshToken: tokenSchema,
    }),
]);

export type GithubTokenRefreshDeps = {
    /** GitHub App OAuth credentials; `null` until the App sign-in is set up. */
    app: { clientId: null | string; clientSecret: null | string };
    /** `null` while the encryption key is missing or malformed. */
    cipher: null | TokenCipher;
    cors: CorsPolicy;
    /** Caller-scoped client (resolves the user); `null` when env is missing. */
    createUserClient: (authHeader: string) => DatabaseClient | null;
    fetchImpl?: typeof fetch;
    now?: () => number;
    rateLimiter: RateLimiter;
    sleep?: (ms: number) => Promise<void>;
    /** `null` when the service role key is missing. */
    store: null | TokenStore;
};

type GetResponse = {
    accessToken: string;
    /** Seconds until `accessToken` expires. */
    expiresIn: number;
    /** Whose token it is, so a tab that switched accounts can drop it. */
    userId: string;
};

const FAILURES = {
    account_mismatch: { error: "github_account_mismatch", status: 403 },
    none: { error: "no_stored_token", status: 404 },
    rejected: { error: "refresh_rejected", status: 401 },
    unavailable: { error: "github_unavailable", status: 502 },
    unreadable: { error: "stored_token_unreadable", status: 409 },
} as const;

type AuthIdentity = {
    id?: string;
    identity_data?: Record<string, unknown>;
    /** `auth.identities.id`; `id` is the account's id at the provider. */
    identity_id?: string;
    provider: string;
};

/**
 * The server side of the GitHub connection (TASK-379, ADR 0044). The GitHub
 * App token pair is stored here, encrypted; the browser holds an access token
 * only.
 *
 * - `{ action: "save", accessToken, refreshToken, expiresIn }`, right after a
 *   GitHub sign-in: stores the pair of the caller's linked GitHub account.
 * - `{ action: "get" }` → a working access token, refreshed when it is due.
 *
 * Until the App credentials and the encryption key are set it answers
 * `503 not_configured`, and the browser works as it did without it.
 *
 * Rule: no log line carries a token, a ciphertext or a raw error message.
 */
export function createGithubTokenRefreshHandler(
    deps: GithubTokenRefreshDeps
): (request: Request) => Promise<Response> {
    const headersFor = (request: Request) =>
        corsHeadersFor(request.headers.get("Origin"), deps.cors);
    const fetchImpl = deps.fetchImpl ?? fetch;
    const now = deps.now ?? Date.now;
    const sleep =
        deps.sleep ??
        ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));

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
        if (isOAuthClientToken(authHeader)) {
            return json({ error: "browser_session_required" }, 403);
        }

        const rawBody = await readBodyText(request, MAX_BODY_BYTES);
        if (!rawBody.ok) {
            return json({ error: rawBody.error }, rawBody.status);
        }
        const body = parseJsonBody(rawBody.text, requestSchema);
        if (!body.ok) {
            return json({ error: body.error }, body.status);
        }

        const { clientId, clientSecret } = deps.app;
        const { cipher, store } = deps;
        if (!clientId || !clientSecret || !cipher) {
            return json({ error: "not_configured" }, 503);
        }

        const userClient = deps.createUserClient(authHeader);
        if (!userClient || !store) {
            console.error(JSON.stringify({ reason: "missing_supabase_env" }));
            return json({ error: "server_misconfigured" }, 500);
        }
        const {
            data: { user },
            error: userError,
        } = await userClient.auth.getUser();
        if (userError || !user) {
            return json({ error: "unauthorized" }, 401);
        }
        const identity = githubIdentity(user.identities);
        if (!identity) {
            return json({ error: "github_not_linked" }, 403);
        }
        const caller = { ...identity, userId: user.id };

        const { action } = body.data;
        const limit = await deps.rateLimiter.check(
            `github-token-${action}:user:${caller.userId}`,
            action === "save" ? SAVE_USER_RULE : GET_USER_RULE
        );
        if (!limit.allowed) {
            return json(
                { error: "rate_limited", retryAfterSec: limit.retryAfterSec },
                429
            );
        }

        if (body.data.action === "save") {
            const { accessToken, expiresIn, refreshToken } = body.data;
            const lookup = await fetchGithubUser(accessToken, fetchImpl);
            if (lookup.status === "unavailable") {
                return json({ error: "github_unavailable" }, 502);
            }
            const verified = lookup.status === "ok";
            if (verified && lookup.githubId !== caller.githubId) {
                return json({ error: "github_account_mismatch" }, 403);
            }
            const token = {
                accessExpiresAt: now() + (verified ? expiresIn * 1000 : 0),
                encryptedPair: await cipher.seal(
                    { accessToken, refreshToken },
                    caller
                ),
                ownerVerified: verified,
            };
            // A dead access token proves no owner, and a refresh may have
            // spent the pair already (a resend that came late): it never
            // replaces a stored one. Stored as expired, so the first `get`
            // refreshes it and checks the owner before handing it out.
            const saved = verified
                ? await store.save(caller, token)
                : await store.saveIfAbsent(caller, token);
            return saved
                ? json({ saved: true })
                : json({ error: "github_not_linked" }, 403);
        }

        const outcome = await currentAccessToken(
            {
                app: { clientId, clientSecret },
                cipher,
                fetchImpl,
                now,
                sleep,
                store,
            },
            caller,
            body.data.refusedToken
        );
        if (outcome.status !== "ok") {
            const { error, status } = FAILURES[outcome.status];
            return json({ error }, status);
        }
        return json({
            accessToken: outcome.accessToken,
            expiresIn: Math.floor((outcome.expiresAt - now()) / 1000),
            userId: caller.userId,
        } satisfies GetResponse);
    }, headersFor);
}

/** The PlotOps user's linked GitHub identity and its GitHub user id, if any. */
export function githubIdentity(
    identities: AuthIdentity[] | null | undefined
): null | { githubId: string; identityId: string } {
    const identity = identities?.find((entry) => entry.provider === "github");
    if (!identity?.identity_id) return null;
    const data = identity.identity_data ?? {};
    for (const candidate of [data.provider_id, data.sub, identity.id]) {
        if (
            (typeof candidate === "string" && candidate.length > 0) ||
            typeof candidate === "number"
        ) {
            return {
                githubId: String(candidate),
                identityId: identity.identity_id,
            };
        }
    }
    return null;
}

/**
 * A token issued to an OAuth client (an MCP client the user connected) carries
 * `client_id`. It may act on Tasks as the user, but must not get their GitHub
 * token. The gateway has verified the signature (`verify_jwt`).
 */
function isOAuthClientToken(authHeader: string): boolean {
    const payload = authHeader.slice("Bearer ".length).split(".")[1];
    if (!payload) return false;
    try {
        const claims: unknown = JSON.parse(
            atob(payload.replaceAll("-", "+").replaceAll("_", "/"))
        );
        return Boolean((claims as null | { client_id?: unknown })?.client_id);
    } catch {
        // Not a readable JWT: `getUser` decides.
        return false;
    }
}
