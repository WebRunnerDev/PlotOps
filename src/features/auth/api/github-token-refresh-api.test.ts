import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { githubTokenServer } from "./github-token-refresh-api";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@/shared/api/supabase", () => ({
    supabase: { functions: { invoke } },
}));

const httpError = (error: string, status: number) => ({
    data: null,
    error: new FunctionsHttpError(Response.json({ error }, { status })),
});

/** Also what a timeout of `invoke` ends in. */
const UNREACHABLE = {
    data: null,
    error: new FunctionsFetchError(new TypeError("Failed to fetch")),
};

const PAIR = {
    accessToken: "ghu_1",
    expiresInSec: 28_800,
    refreshToken: "ghr_1",
};

afterEach(() => {
    invoke.mockReset();
});

describe("githubTokenServer", () => {
    it("reads the token and its owner", async () => {
        invoke.mockResolvedValue({
            data: { accessToken: "ghu_1", expiresIn: 60, userId: "user_a" },
            error: null,
        });

        await expect(githubTokenServer.get("ghu_0")).resolves.toEqual({
            accessToken: "ghu_1",
            expiresInSec: 60,
            ownerUserId: "user_a",
            status: "ok",
        });
        expect(invoke).toHaveBeenCalledWith("github-token-refresh", {
            body: { action: "get", refusedToken: "ghu_0" },
            timeout: 50_000,
        });
    });

    it.each([
        ["no_stored_token", 404],
        ["not_configured", 503],
        ["refresh_rejected", 401],
        ["github_account_mismatch", 403],
        ["github_not_linked", 403],
        ["stored_token_unreadable", 409],
    ])("answers none to %s: only a reconnect helps", async (code, status) => {
        invoke.mockResolvedValue(httpError(code, status));

        await expect(githubTokenServer.get()).resolves.toEqual({
            status: "none",
        });
    });

    it.each([
        ["github_unavailable", 502],
        ["rate_limited", 429],
        ["internal_error", 500],
    ])("answers unavailable to %s: it may pass", async (code, status) => {
        invoke.mockResolvedValue(httpError(code, status));

        await expect(githubTokenServer.get()).resolves.toEqual({
            status: "unavailable",
        });
    });

    it("get answers unavailable when the function cannot be reached", async () => {
        invoke.mockResolvedValue(UNREACHABLE);

        await expect(githubTokenServer.get()).resolves.toEqual({
            status: "unavailable",
        });
    });

    it("save answers unavailable when the function cannot be reached", async () => {
        invoke.mockResolvedValue(UNREACHABLE);

        await expect(githubTokenServer.save(PAIR)).resolves.toBe("unavailable");
    });

    it("sends the pair to be saved", async () => {
        invoke.mockResolvedValue({ data: { saved: true }, error: null });

        await expect(githubTokenServer.save(PAIR)).resolves.toBe("saved");
        expect(invoke).toHaveBeenCalledWith("github-token-refresh", {
            body: {
                accessToken: "ghu_1",
                action: "save",
                expiresIn: 28_800,
                refreshToken: "ghr_1",
            },
            timeout: 50_000,
        });
    });

    it("answers refused when the server will not store the pair", async () => {
        invoke.mockResolvedValue(httpError("not_configured", 503));

        await expect(githubTokenServer.save(PAIR)).resolves.toBe("refused");
    });
});
