import { describe, expect, it, vi } from "vitest";

import type { DatabaseClient } from "../_shared/database-client.ts";
import type { RateLimiter } from "../_shared/postgres-rate-limit";

import {
    createGithubTokenRefreshHandler,
    githubIdFromIdentities,
} from "./handler";

const APP_ORIGIN = "https://plotops.webrunner.dev";
const GITHUB_ID = 4242;

const GITHUB_IDENTITY = {
    id: String(GITHUB_ID),
    identity_data: { provider_id: String(GITHUB_ID), sub: String(GITHUB_ID) },
    provider: "github",
};

type GithubFake = {
    /** Body of `POST /login/oauth/access_token`. */
    token?: unknown;
    tokenStatus?: number;
    /** `GET /user` id for the new access token. */
    userId?: number;
    userStatus?: number;
};

function githubFetch(fake: GithubFake = {}) {
    return vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "https://github.com/login/oauth/access_token") {
            return Response.json(
                fake.token ?? {
                    access_token: "ghu_new",
                    expires_in: 28_800,
                    refresh_token: "ghr_new",
                    refresh_token_expires_in: 15_897_600,
                    scope: "",
                    token_type: "bearer",
                },
                { status: fake.tokenStatus ?? 200 }
            );
        }
        if (url === "https://api.github.com/user") {
            const headers = init?.headers as Record<string, string>;
            if (headers.Authorization !== "Bearer ghu_new") {
                return new Response("{}", { status: 401 });
            }
            return Response.json(
                { id: fake.userId ?? GITHUB_ID, login: "octo" },
                { status: fake.userStatus ?? 200 }
            );
        }
        return new Response("{}", { status: 404 });
    });
}

function request(body: unknown, authorization = "Bearer jwt"): Request {
    return new Request("https://edge.test/github-token-refresh", {
        body: JSON.stringify(body),
        headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
            Origin: APP_ORIGIN,
        },
        method: "POST",
    });
}

function setup(
    options: {
        app?: { clientId: null | string; clientSecret: null | string };
        fetchImpl?: ReturnType<typeof githubFetch>;
        rateLimiter?: RateLimiter;
        user?: null | { id: string; identities?: unknown[] };
    } = {}
) {
    const fetchImpl = options.fetchImpl ?? githubFetch();
    const userClient = {
        auth: {
            getUser: vi.fn(async () => ({
                data: {
                    user:
                        options.user === undefined
                            ? { id: "user-1", identities: [GITHUB_IDENTITY] }
                            : options.user,
                },
                error: null,
            })),
        },
    } as unknown as DatabaseClient;

    const handler = createGithubTokenRefreshHandler({
        app: options.app ?? { clientId: "Iv23client", clientSecret: "secret" },
        cors: {
            allowedOrigins: [APP_ORIGIN],
            allowHeaders: "authorization, content-type",
        },
        createUserClient: () => userClient,
        fetchImpl: fetchImpl as unknown as typeof fetch,
        rateLimiter: options.rateLimiter ?? {
            check: async () => ({ allowed: true }),
        },
    });
    return { fetchImpl, handler };
}

describe("github-token-refresh handler", () => {
    it("rotates the pair with the App's client secret", async () => {
        const { fetchImpl, handler } = setup();

        const response = await handler(request({ refreshToken: "ghr_old" }));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            accessToken: "ghu_new",
            expiresIn: 28_800,
            refreshToken: "ghr_new",
        });
        const [url, init] = fetchImpl.mock.calls[0] ?? [];
        expect(url).toBe("https://github.com/login/oauth/access_token");
        const sent = new URLSearchParams(String(init?.body));
        expect(Object.fromEntries(sent)).toEqual({
            client_id: "Iv23client",
            client_secret: "secret",
            grant_type: "refresh_token",
            refresh_token: "ghr_old",
        });
        expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
            APP_ORIGIN
        );
    });

    it("answers 401 refresh_rejected for a spent or expired refresh token", async () => {
        const { handler } = setup({
            fetchImpl: githubFetch({
                token: {
                    error: "bad_refresh_token",
                    error_description:
                        "The refresh token passed is incorrect or expired.",
                },
            }),
        });

        const response = await handler(request({ refreshToken: "ghr_old" }));

        expect(response.status).toBe(401);
        await expect(response.json()).resolves.toEqual({
            error: "refresh_rejected",
        });
    });

    it("returns nothing when the token belongs to another GitHub account", async () => {
        const { handler } = setup({
            fetchImpl: githubFetch({ userId: 9999 }),
        });

        const response = await handler(request({ refreshToken: "ghr_stolen" }));

        expect(response.status).toBe(403);
        const body = await response.json();
        expect(body).toEqual({ error: "github_account_mismatch" });
        expect(JSON.stringify(body)).not.toContain("ghu_new");
    });

    it("refuses a caller without a linked GitHub identity before calling GitHub", async () => {
        const { fetchImpl, handler } = setup({
            user: {
                id: "user-1",
                identities: [{ id: "g-1", provider: "google" }],
            },
        });

        const response = await handler(request({ refreshToken: "ghr_old" }));

        expect(response.status).toBe(403);
        await expect(response.json()).resolves.toEqual({
            error: "github_not_linked",
        });
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("answers 503 not_configured until the App credentials are set", async () => {
        const { fetchImpl, handler } = setup({
            app: { clientId: null, clientSecret: null },
        });

        const response = await handler(request({ refreshToken: "ghr_old" }));

        expect(response.status).toBe(503);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("answers 502 when GitHub fails", async () => {
        const { handler } = setup({
            fetchImpl: githubFetch({ tokenStatus: 500 }),
        });

        const response = await handler(request({ refreshToken: "ghr_old" }));

        expect(response.status).toBe(502);
    });

    it("rejects callers without a session, bad bodies and rate-limited users", async () => {
        const signedOut = setup({ user: null });
        const noSession = await signedOut.handler(
            request({ refreshToken: "ghr_old" })
        );
        expect(noSession.status).toBe(401);

        const ok = setup();
        const basicAuth = await ok.handler(
            request({ refreshToken: "ghr_old" }, "Basic x")
        );
        expect(basicAuth.status).toBe(401);
        const badBody = await ok.handler(
            request({ refreshToken: "bad token!" })
        );
        expect(badBody.status).toBe(400);

        const limited = setup({
            rateLimiter: {
                check: async () => ({ allowed: false, retryAfterSec: 60 }),
            },
        });
        const response = await limited.handler(
            request({ refreshToken: "ghr_old" })
        );
        expect(response.status).toBe(429);
        expect(limited.fetchImpl).not.toHaveBeenCalled();
    });
});

describe("githubIdFromIdentities", () => {
    it("reads the GitHub user id of the github identity", () => {
        expect(githubIdFromIdentities([GITHUB_IDENTITY])).toBe("4242");
        expect(
            githubIdFromIdentities([
                { id: "4242", identity_data: {}, provider: "github" },
            ])
        ).toBe("4242");
    });

    it("is null without a github identity", () => {
        expect(githubIdFromIdentities([])).toBeNull();
        expect(githubIdFromIdentities()).toBeNull();
        expect(
            githubIdFromIdentities([{ id: "x", provider: "google" }])
        ).toBeNull();
    });
});
