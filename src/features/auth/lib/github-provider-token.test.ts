import { describe, expect, it } from "vitest";

import {
    githubProviderRefreshTokenFromSession,
    githubProviderTokenFromSession,
} from "@/features/auth/lib/github-provider-token";

describe("githubProviderTokenFromSession", () => {
    it("returns the provider token for a GitHub OAuth session", () => {
        expect(
            githubProviderTokenFromSession({
                provider_token: "gho_abc",
                user: { app_metadata: { provider: "github" } },
            })
        ).toBe("gho_abc");
    });

    it("ignores Google (and other) provider tokens", () => {
        expect(
            githubProviderTokenFromSession({
                provider_token: "ya29.google-token",
                user: { app_metadata: { provider: "google" } },
            })
        ).toBeNull();
    });

    it("accepts GitHub token when Google is primary but GitHub identity is linked", () => {
        expect(
            githubProviderTokenFromSession({
                provider_token: "gho_linked-account",
                user: {
                    app_metadata: {
                        provider: "google",
                        providers: ["google", "github"],
                    },
                },
            })
        ).toBe("gho_linked-account");
    });

    it("rejects Google token even when GitHub identity is linked", () => {
        expect(
            githubProviderTokenFromSession({
                provider_token: "ya29.google-token",
                user: {
                    app_metadata: {
                        provider: "google",
                        providers: ["google", "github"],
                    },
                },
            })
        ).toBeNull();
    });

    it("returns null when the session has no provider token", () => {
        expect(
            githubProviderTokenFromSession({
                user: { app_metadata: { provider: "github" } },
            })
        ).toBeNull();
    });
});

const GITHUB_USER = { app_metadata: { provider: "github" } };

describe("githubProviderRefreshTokenFromSession", () => {
    it("returns a GitHub App refresh token next to a GitHub provider token", () => {
        expect(
            githubProviderRefreshTokenFromSession({
                provider_refresh_token: "ghr_abc",
                provider_token: "ghu_abc",
                user: GITHUB_USER,
            })
        ).toBe("ghr_abc");
    });

    it("ignores refresh tokens of other providers and sessions without one", () => {
        expect(
            githubProviderRefreshTokenFromSession({
                provider_refresh_token: "1//google-refresh",
                provider_token: "ya29.google",
                user: {
                    app_metadata: {
                        provider: "google",
                        providers: ["google", "github"],
                    },
                },
            })
        ).toBeNull();
        expect(
            githubProviderRefreshTokenFromSession({
                provider_token: "gho_abc",
                user: GITHUB_USER,
            })
        ).toBeNull();
        expect(githubProviderRefreshTokenFromSession(null)).toBeNull();
    });
});
