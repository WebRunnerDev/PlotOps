import type { User } from "@supabase/supabase-js";

import { describe, expect, it } from "vitest";

import { githubReconnectNeed } from "./github-reconnect-need";

function user(providers: string[]): User {
    return {
        app_metadata: { provider: providers[0], providers },
        aud: "authenticated",
        created_at: "2026-01-01T00:00:00Z",
        id: "user-1",
        identities: [],
        user_metadata: {},
    } as User;
}

describe("githubReconnectNeed", () => {
    it("offers nothing without a PlotOps user", () => {
        expect(githubReconnectNeed(undefined, null, false)).toBeUndefined();
    });

    it("offers connect to an account with no GitHub identity", () => {
        expect(githubReconnectNeed(user(["google"]), null, false)).toBe(
            "connect"
        );
        expect(githubReconnectNeed(user(["email"]), "gho_token", false)).toBe(
            "connect"
        );
    });

    it("offers reconnect when the GitHub token is gone", () => {
        expect(githubReconnectNeed(user(["github"]), null, false)).toBe(
            "reconnect"
        );
        expect(
            githubReconnectNeed(user(["google", "github"]), null, false)
        ).toBe("reconnect");
    });

    it("offers nothing while the token is being restored", () => {
        expect(
            githubReconnectNeed(user(["github"]), null, true)
        ).toBeUndefined();
    });

    it("offers nothing while the GitHub token is there", () => {
        expect(
            githubReconnectNeed(user(["github"]), "gho_token", false)
        ).toBeUndefined();
    });
});
