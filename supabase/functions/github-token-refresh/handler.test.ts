import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DatabaseClient } from "../_shared/database-client.ts";
import type { RateLimiter } from "../_shared/postgres-rate-limit";

import { createFakeGithub, createMemoryTokenStore } from "./fakes.test-helper";
import { createGithubTokenRefreshHandler, githubIdentity } from "./handler";
import { createTokenCipher } from "./token-cipher";

const APP_ORIGIN = "https://plotops.webrunner.dev";
const GITHUB_ID = 4242;
const HOUR_MS = 60 * 60 * 1000;
const KEY = btoa("k".repeat(32));

const USER = {
    id: "user-1",
    identities: [
        {
            id: String(GITHUB_ID),
            identity_data: { sub: String(GITHUB_ID) },
            identity_id: "identity-1",
            provider: "github",
        },
    ],
};

const FRESH_PAIR = {
    accessToken: "ghu_octo",
    action: "save",
    expiresIn: 28_800,
    refreshToken: "ghr_octo",
};

type SetupOptions = {
    app?: { clientId: null | string; clientSecret: null | string };
    encryptionKey?: string;
    rateLimiter?: RateLimiter;
    user?: null | { id: string; identities?: unknown[] };
};

function jwt(claims: object): string {
    return `header.${btoa(JSON.stringify(claims)).replaceAll("=", "")}.sig`;
}

function setup(options: SetupOptions = {}) {
    const github = createFakeGithub({ octo: GITHUB_ID, stranger: 9999 });
    const database = createMemoryTokenStore();
    const clock = { now: Date.parse("2026-12-31T00:00:00Z") };
    const user = options.user === undefined ? USER : options.user;
    const handler = createGithubTokenRefreshHandler({
        app: options.app ?? {
            clientId: "Iv23client",
            clientSecret: "app-secret",
        },
        cipher: createTokenCipher(
            "encryptionKey" in options ? options.encryptionKey : KEY
        ),
        cors: {
            allowedOrigins: [APP_ORIGIN],
            allowHeaders: "authorization, content-type",
        },
        createUserClient: () =>
            ({
                auth: {
                    getUser: async () => ({ data: { user }, error: null }),
                },
            }) as unknown as DatabaseClient,
        fetchImpl: github.fetchImpl,
        now: () => clock.now,
        rateLimiter: options.rateLimiter ?? {
            check: async () => ({ allowed: true }),
        },
        sleep: async (ms) => {
            clock.now += ms;
            await new Promise((resolve) => setTimeout(resolve, 5));
        },
        store: database.store,
    });
    const call = async (body: unknown, token = jwt({ sub: "user-1" })) => {
        const response = await handler(
            new Request("https://edge.test/github-token-refresh", {
                body: JSON.stringify(body),
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                    Origin: APP_ORIGIN,
                },
                method: "POST",
            })
        );
        return {
            body: (await response.json()) as Record<string, unknown>,
            headers: response.headers,
            status: response.status,
        };
    };
    return { call, clock, database, github };
}

const logged: string[] = [];

beforeEach(() => {
    logged.length = 0;
    for (const method of ["error", "log", "warn"] as const) {
        vi.spyOn(console, method).mockImplementation((...values) => {
            logged.push(values.map(String).join(" "));
        });
    }
});

afterEach(() => {
    vi.restoreAllMocks();
    // Every case of this file: whatever happened, no token reached the log.
    expect(logged.join("\n")).not.toMatch(/gh[ur]_/);
});

describe("github-token-refresh: save, then get", () => {
    it("hands back the stored access token without refreshing it while it is valid", async () => {
        const { call, clock, github } = setup();

        const saved = await call(FRESH_PAIR);
        clock.now += HOUR_MS;
        const restored = await call({ action: "get" });

        expect(saved).toMatchObject({ body: { saved: true }, status: 200 });
        expect(restored.status).toBe(200);
        expect(restored.body).toEqual({
            accessToken: "ghu_octo",
            expiresIn: 25_200,
            userId: "user-1",
        });
        expect(github.state.refreshCalls).toBe(0);
        expect(restored.headers.get("Access-Control-Allow-Origin")).toBe(
            APP_ORIGIN
        );
    });

    it("stores no token in clear text", async () => {
        const { call, database } = setup();

        await call(FRESH_PAIR);

        const stored = JSON.stringify([...database.rows.values()]);
        expect(stored).toContain("v1.");
        expect(stored).not.toMatch(/gh[ur]_/);
    });

    it("never returns the refresh token", async () => {
        const { call, clock } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;

        const answer = await call({ action: "get" });

        expect(answer.body.accessToken).toBe("ghu_new1");
        expect(JSON.stringify(answer.body)).not.toContain("ghr_");
    });

    it("refreshes a token with less than ten minutes left and stores the new pair", async () => {
        const { call, clock, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS - 9 * 60 * 1000;

        const first = await call({ action: "get" });
        const second = await call({ action: "get" });

        expect(first.body).toMatchObject({
            accessToken: "ghu_new1",
            expiresIn: 28_800,
        });
        expect(second.body.accessToken).toBe("ghu_new1");
        expect(github.state.refreshCalls).toBe(1);
    });

    it("refreshes a valid-looking token that GitHub refused", async () => {
        const { call } = setup();
        await call(FRESH_PAIR);

        const answer = await call({ action: "get", refusedToken: "ghu_octo" });

        expect(answer.body.accessToken).toBe("ghu_new1");
    });

    it("keeps the stored token when the refused one is older", async () => {
        const { call, github } = setup();
        await call(FRESH_PAIR);

        const answer = await call({ action: "get", refusedToken: "ghu_old" });

        expect(answer.body.accessToken).toBe("ghu_octo");
        expect(github.state.refreshCalls).toBe(0);
    });

    it("answers 404 no_stored_token when nothing is stored", async () => {
        const { call } = setup();

        const answer = await call({ action: "get" });

        expect(answer).toMatchObject({
            body: { error: "no_stored_token" },
            status: 404,
        });
    });
});

describe("github-token-refresh: concurrent devices", () => {
    it("spends the refresh token once and gives both devices the same live token", async () => {
        const { call, clock, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;

        const [laptop, phone] = await Promise.all([
            call({ action: "get" }),
            call({ action: "get" }),
        ]);

        expect(github.state.refreshCalls).toBe(1);
        expect(laptop.body.accessToken).toBe("ghu_new1");
        expect(phone.body.accessToken).toBe("ghu_new1");
        expect(github.isAlive("ghu_new1")).toBe(true);
    });

    it("answers 502 while another device's refresh hangs, and takes over once its claim expires", async () => {
        const { call, clock, database } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        const row = await database.store.read("user-1");
        await database.store.claimRefresh(
            "user-1",
            row!.version,
            clock.now,
            clock.now + 30_000
        );

        const waiting = await call({ action: "get" });
        clock.now += 30_000;
        const later = await call({ action: "get" });

        expect(waiting.status).toBe(502);
        expect(later.body.accessToken).toBe("ghu_new1");
    });

    it("a sign-in during a refresh wins over the refreshed pair", async () => {
        const { call, clock, database, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        github.state.whileRefreshing = async () => {
            await database.store.save(
                { identityId: "identity-1", userId: "user-1" },
                {
                    accessExpiresAt: clock.now + 8 * HOUR_MS,
                    encryptedPair: await createTokenCipher(KEY)!.seal(
                        { accessToken: "ghu_signin", refreshToken: "ghr_x" },
                        { identityId: "identity-1", userId: "user-1" }
                    ),
                    ownerVerified: true,
                }
            );
        };

        await expect(call({ action: "get" })).resolves.toMatchObject({
            body: { accessToken: "ghu_signin" },
        });
    });
});

describe("github-token-refresh: failures", () => {
    it("deletes the pair when GitHub rejects the refresh token", async () => {
        const { call, clock, database, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        github.revokeAll();

        const answer = await call({ action: "get" });

        expect(answer).toMatchObject({
            body: { error: "refresh_rejected" },
            status: 401,
        });
        expect(database.rows.size).toBe(0);
    });

    it.each([
        ["a GitHub outage", () => new Response("{}", { status: 503 })],
        [
            "a wrong client secret",
            () => Response.json({ error: "incorrect_client_credentials" }),
        ],
        [
            "a network failure",
            () => {
                throw new TypeError("fetch failed");
            },
        ],
    ])(
        "keeps the pair after %s and refreshes on the next call",
        async (_, answer) => {
            const { call, clock, github } = setup();
            await call(FRESH_PAIR);
            clock.now += 8 * HOUR_MS;
            github.state.nextRefreshAnswers.push(answer);

            const failed = await call({ action: "get" });
            const retried = await call({ action: "get" });

            expect(failed).toMatchObject({
                body: { error: "github_unavailable" },
                status: 502,
            });
            expect(retried.body.accessToken).toBe("ghu_new1");
        }
    );

    it("keeps the new pair when the owner check after a refresh fails for now", async () => {
        const { call, clock, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        github.state.userLookupStatus = 500;

        const failed = await call({ action: "get" });
        github.state.userLookupStatus = 200;
        const retried = await call({ action: "get" });

        expect(failed.status).toBe(502);
        expect(retried.body.accessToken).toBe("ghu_new1");
        expect(github.state.refreshCalls).toBe(1);
    });

    it("deletes an unchecked pair when the user revoked the App before its owner check", async () => {
        const { call, clock, database, github } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        github.state.userLookupStatus = 500;
        await call({ action: "get" });
        github.state.userLookupStatus = 200;
        github.revokeAll();

        const answer = await call({ action: "get" });

        expect(answer).toMatchObject({
            body: { error: "refresh_rejected" },
            status: 401,
        });
        expect(database.rows.size).toBe(0);
    });

    it("retries the write of a refreshed pair", async () => {
        const { call, clock, database } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        database.state.failReplace = 2;

        await call({ action: "get" });
        const second = await call({ action: "get" });

        expect(second.body.accessToken).toBe("ghu_new1");
    });

    it("answers 409 and keeps the row when the encryption key changed", async () => {
        const { call, database } = setup();
        await database.store.save(
            { identityId: "identity-1", userId: "user-1" },
            {
                accessExpiresAt: Date.now() + HOUR_MS,
                encryptedPair: await createTokenCipher(
                    btoa("o".repeat(32))
                )!.seal(
                    { accessToken: "ghu_octo", refreshToken: "ghr_octo" },
                    { identityId: "identity-1", userId: "user-1" }
                ),
                ownerVerified: true,
            }
        );

        const answer = await call({ action: "get" });

        expect(answer).toMatchObject({
            body: { error: "stored_token_unreadable" },
            status: 409,
        });
        expect(database.rows.size).toBe(1);
    });
});

describe("github-token-refresh: ownership", () => {
    it("refuses to store a pair of another GitHub account", async () => {
        const { call, database } = setup();

        const answer = await call({
            ...FRESH_PAIR,
            accessToken: "ghu_stranger",
            refreshToken: "ghr_stranger",
        });

        expect(answer).toMatchObject({
            body: { error: "github_account_mismatch" },
            status: 403,
        });
        expect(database.rows.size).toBe(0);
    });

    it("gives nothing for a stolen refresh token saved next to the caller's own access token", async () => {
        const { call, clock, database } = setup();
        await call({ ...FRESH_PAIR, refreshToken: "ghr_stranger" });
        clock.now += 8 * HOUR_MS;

        const answer = await call({ action: "get" });

        expect(answer.status).toBe(403);
        expect(answer.body).toEqual({ error: "github_account_mismatch" });
        expect(database.rows.size).toBe(0);
    });

    it("stores a pair whose access token is dead, and checks its owner on the first get", async () => {
        const { call } = setup();

        const saved = await call({
            accessToken: "ghu_expired",
            action: "save",
            expiresIn: 0,
            refreshToken: "ghr_octo",
        });
        const restored = await call({ action: "get" });

        expect(saved.status).toBe(200);
        expect(restored.body.accessToken).toBe("ghu_new1");
    });

    it("a late save of a pair whose access token is dead keeps the newer pair", async () => {
        const { call, clock } = setup();
        await call(FRESH_PAIR);
        clock.now += 8 * HOUR_MS;
        await call({ action: "get" });

        const late = await call(FRESH_PAIR);
        const restored = await call({ action: "get" });

        expect(late.status).toBe(200);
        expect(restored.body.accessToken).toBe("ghu_new1");
    });

    it("a new sign-in replaces the stored pair", async () => {
        const { call } = setup();
        await call({
            accessToken: "ghu_expired",
            action: "save",
            expiresIn: 0,
            refreshToken: "ghr_expired",
        });

        await call(FRESH_PAIR);

        await expect(call({ action: "get" })).resolves.toMatchObject({
            body: { accessToken: "ghu_octo" },
        });
    });

    it("does not store a pair while GitHub cannot confirm its owner", async () => {
        const { call, database, github } = setup();
        github.state.userLookupStatus = 500;

        const answer = await call(FRESH_PAIR);

        expect(answer.status).toBe(502);
        expect(database.rows.size).toBe(0);
    });

    it("gives nothing after another GitHub identity was linked", async () => {
        const { call, database } = setup();
        await call(FRESH_PAIR);
        const row = database.rows.get("user-1")!;
        database.rows.set("user-1", { ...row, identityId: "identity-old" });

        const answer = await call({ action: "get" });

        expect(answer.body).toEqual({ error: "no_stored_token" });
    });

    it("answers 403 to a save that arrives after GitHub was unlinked", async () => {
        const { call, database } = setup();
        database.state.identityGone = true;

        const answer = await call(FRESH_PAIR);

        expect(answer).toMatchObject({
            body: { error: "github_not_linked" },
            status: 403,
        });
    });
});

describe("github-token-refresh: who may call", () => {
    it("refuses a token issued to an OAuth client such as MCP", async () => {
        const { call } = setup();
        await call(FRESH_PAIR);

        const answer = await call(
            { action: "get" },
            jwt({ client_id: "mcp-client", sub: "user-1" })
        );

        expect(answer).toMatchObject({
            body: { error: "browser_session_required" },
            status: 403,
        });
    });

    it("refuses a caller without a linked GitHub identity", async () => {
        const { call } = setup({
            user: { id: "user-1", identities: [{ provider: "google" }] },
        });

        const answer = await call({ action: "get" });

        expect(answer).toMatchObject({
            body: { error: "github_not_linked" },
            status: 403,
        });
    });

    it("refuses a caller without a session", async () => {
        const { call } = setup({ user: null });

        await expect(call({ action: "get" })).resolves.toMatchObject({
            status: 401,
        });
    });

    it.each([
        ["no App credentials", { app: { clientId: null, clientSecret: null } }],
        ["no encryption key", { encryptionKey: undefined }],
        ["a short encryption key", { encryptionKey: btoa("short") }],
    ])("answers 503 not_configured with %s", async (_, options) => {
        const { call } = setup(options);

        await expect(call({ action: "get" })).resolves.toMatchObject({
            body: { error: "not_configured" },
            status: 503,
        });
    });

    it.each([
        ["an unknown action", { action: "delete" }],
        ["a token with spaces", { ...FRESH_PAIR, refreshToken: "bad token" }],
        ["the body of the previous build", { refreshToken: "ghr_octo" }],
    ])("answers 400 to %s", async (_, body) => {
        const { call } = setup();

        await expect(call(body)).resolves.toMatchObject({ status: 400 });
    });

    it("limits restores and saves apart", async () => {
        const buckets: string[] = [];
        const { call } = setup({
            rateLimiter: {
                check: async (bucket) => {
                    buckets.push(bucket);
                    return bucket.startsWith("github-token-get")
                        ? { allowed: false, retryAfterSec: 60 }
                        : { allowed: true };
                },
            },
        });

        const restored = await call({ action: "get" });
        const saved = await call(FRESH_PAIR);

        expect(restored.status).toBe(429);
        expect(saved.status).toBe(200);
        expect(buckets).toEqual([
            "github-token-get:user:user-1",
            "github-token-save:user:user-1",
        ]);
    });
});

describe("githubIdentity", () => {
    it("reads the identity row id and the GitHub user id", () => {
        expect(githubIdentity(USER.identities)).toEqual({
            githubId: "4242",
            identityId: "identity-1",
        });
    });

    it.each([
        ["an empty list", []],
        ["no list", undefined],
        ["another provider only", [{ identity_id: "x", provider: "google" }]],
    ])("is null for %s", (_, identities) => {
        expect(githubIdentity(identities)).toBeNull();
    });
});
