import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    clearGitHubAccessToken,
    getGitHubAccessToken,
    getGitHubAccessTokenOwnerId,
    GITHUB_APP_TOKEN_LIFETIME_MS,
    type GitHubTokenServer,
    HANDOFF_WAIT_MS,
    isGitHubTokenRestoring,
    REFRESH_AHEAD_MS,
    REFRESH_RETRY_MS,
    RESTORE_PATIENCE_MS,
    restoreGitHubAccessToken,
    retainGitHubAccessTokenForUser,
    setGitHubAccessToken,
    setGitHubTokenServer,
    subscribeGitHubAccessToken,
    validateGitHubAccessToken,
} from "@/features/auth/model/github-token";

import { ACCESS_TOKEN_MARGIN_MS } from "../../../../supabase/functions/github-token-refresh/stored-access-token";

const STORAGE_KEY = "plotops_github_provider_token";
const CHANNEL_NAME = "plotops_github_provider_token";

function createMemoryStorage(): Storage {
    const store = new Map<string, string>();
    return {
        clear: () => {
            store.clear();
        },
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => [...store.keys()][index] ?? null,
        get length() {
            return store.size;
        },
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    };
}

/** Signed out, let a peer's late answers arrive here, not in the next case. */
async function drainMessages() {
    clearGitHubAccessToken();
    await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("GitHub access token SoT", () => {
    beforeEach(() => {
        vi.stubGlobal("localStorage", createMemoryStorage());
        vi.stubGlobal("sessionStorage", createMemoryStorage());
        clearGitHubAccessToken();
    });

    afterEach(() => {
        clearGitHubAccessToken();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("keeps the token in memory and sessionStorage, never localStorage", () => {
        setGitHubAccessToken("gh_token_1", "user_a");

        expect(getGitHubAccessToken()).toBe("gh_token_1");
        expect(getGitHubAccessTokenOwnerId()).toBe("user_a");
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toContain(
            "gh_token_1"
        );
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toContain(
            "user_a"
        );
        expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it("clears memory, sessionStorage and a pre-TASK-169 localStorage copy", () => {
        setGitHubAccessToken("gh_token_1", "user_a");
        globalThis.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ ownerUserId: "user_a", token: "gh_old" })
        );
        clearGitHubAccessToken();

        expect(getGitHubAccessToken()).toBeNull();
        expect(getGitHubAccessTokenOwnerId()).toBeNull();
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
        expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it("notifies subscribers on set and clear", () => {
        const listener = vi.fn();
        const unsubscribe = subscribeGitHubAccessToken(listener);

        setGitHubAccessToken("gh_token_1", "user_a");
        expect(listener).toHaveBeenCalledTimes(1);

        clearGitHubAccessToken();
        expect(listener).toHaveBeenCalledTimes(2);

        unsubscribe();
        setGitHubAccessToken("gh_token_2", "user_b");
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it("clears a cached token when a different user signs in without provider_token", () => {
        setGitHubAccessToken("gh_token_user_a", "user_a");

        expect(retainGitHubAccessTokenForUser("user_b")).toBeNull();
        expect(getGitHubAccessToken()).toBeNull();
        expect(getGitHubAccessTokenOwnerId()).toBeNull();
    });

    it("keeps a cached token when it belongs to the current user", () => {
        setGitHubAccessToken("gh_token_user_a", "user_a");

        expect(retainGitHubAccessTokenForUser("user_a")).toBe(
            "gh_token_user_a"
        );
        expect(getGitHubAccessToken()).toBe("gh_token_user_a");
        expect(getGitHubAccessTokenOwnerId()).toBe("user_a");
    });

    it("restores the token from sessionStorage after a reload", () => {
        globalThis.sessionStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ ownerUserId: "user_a", token: "gh_session" })
        );

        expect(retainGitHubAccessTokenForUser("user_a")).toBe("gh_session");
    });

    it("moves a bound localStorage token into sessionStorage once", () => {
        globalThis.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ ownerUserId: "user_a", token: "gh_legacy" })
        );

        expect(retainGitHubAccessTokenForUser("user_a")).toBe("gh_legacy");
        expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBeNull();
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toContain(
            "gh_legacy"
        );
    });

    it("discards a legacy unbound token from localStorage", () => {
        globalThis.localStorage.setItem(STORAGE_KEY, "legacy_plain_token");

        expect(retainGitHubAccessTokenForUser("user_a")).toBeNull();
        expect(getGitHubAccessToken()).toBeNull();
        expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBeNull();
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it("validateGitHubAccessToken returns true on ok response", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
            })
        );

        await expect(validateGitHubAccessToken("good")).resolves.toBe(true);
        expect(fetch).toHaveBeenCalledWith(
            "https://api.github.com/user",
            expect.objectContaining({
                headers: expect.objectContaining({
                    Authorization: "Bearer good",
                }),
            })
        );
    });

    it("validateGitHubAccessToken returns false on 401", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
                ok: false,
                status: 401,
            })
        );

        await expect(validateGitHubAccessToken("stale")).resolves.toBe(false);
    });

    it("validateGitHubAccessToken keeps the token on network failure", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
        );

        await expect(validateGitHubAccessToken("maybe")).resolves.toBe(true);
    });
});

describe("GitHub access token handoff between tabs", () => {
    let peer: BroadcastChannel;
    let received: unknown[];

    beforeEach(() => {
        vi.stubGlobal("localStorage", createMemoryStorage());
        vi.stubGlobal("sessionStorage", createMemoryStorage());
        clearGitHubAccessToken();
        received = [];
        peer = new BroadcastChannel(CHANNEL_NAME);
        peer.addEventListener("message", (event) => {
            received.push(event.data);
        });
    });

    afterEach(async () => {
        peer.close();
        await drainMessages();
        vi.unstubAllGlobals();
    });

    it("asks other tabs when nothing is cached and adopts the answer", async () => {
        peer.addEventListener("message", (event) => {
            const data = event.data as { type: string; userId: string };
            if (data.type === "request" && data.userId === "user_a") {
                peer.postMessage({
                    token: "gh_peer",
                    type: "token",
                    userId: "user_a",
                });
            }
        });
        const listener = vi.fn();
        const unsubscribe = subscribeGitHubAccessToken(listener);

        expect(retainGitHubAccessTokenForUser("user_a")).toBeNull();

        await vi.waitFor(() => {
            expect(getGitHubAccessToken()).toBe("gh_peer");
        });
        expect(getGitHubAccessTokenOwnerId()).toBe("user_a");
        expect(listener).toHaveBeenCalledTimes(1);
        expect(globalThis.sessionStorage.getItem(STORAGE_KEY)).toContain(
            "gh_peer"
        );
        unsubscribe();
    });

    it("answers another tab only for the user that owns the token", async () => {
        setGitHubAccessToken("gh_a", "user_a");
        // The fresh-token push arrives first; only the answers matter here.
        await vi.waitFor(() => {
            expect(received).toHaveLength(1);
        });
        received.length = 0;

        peer.postMessage({ type: "request", userId: "user_b" });
        peer.postMessage({ type: "request", userId: "user_a" });

        await vi.waitFor(() => {
            expect(received).toContainEqual({
                token: "gh_a",
                type: "token",
                userId: "user_a",
            });
        });
        expect(received).toHaveLength(1);
    });

    it("pushes a fresh token to the other tabs", async () => {
        setGitHubAccessToken("gh_fresh", "user_a");

        await vi.waitFor(() => {
            expect(received).toContainEqual({
                token: "gh_fresh",
                type: "token",
                userId: "user_a",
            });
        });
    });

    it("ignores pushed tokens while signed out", async () => {
        peer.postMessage({ token: "gh_x", type: "token", userId: "user_a" });
        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(getGitHubAccessToken()).toBeNull();
    });

    it("ignores tokens of another user", async () => {
        const listener = vi.fn();
        const unsubscribe = subscribeGitHubAccessToken(listener);

        retainGitHubAccessTokenForUser("user_a");
        peer.postMessage({ token: "gh_b", type: "token", userId: "user_b" });
        peer.postMessage({ token: "gh_a", type: "token", userId: "user_a" });

        await vi.waitFor(() => {
            expect(getGitHubAccessToken()).toBe("gh_a");
        });
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
    });
});

function okAnswer(accessToken: string, ownerUserId = "user_a") {
    return {
        accessToken,
        expiresInSec: 28_800,
        ownerUserId,
        status: "ok",
    } as const;
}

/** Everything the browser keeps after the page is gone. */
function stored(): string {
    return [globalThis.sessionStorage, globalThis.localStorage]
        .map((storage) => storage.getItem(STORAGE_KEY) ?? "")
        .join("");
}

/** GitHub answers 401 to these tokens and accepts any other. */
function stubGitHub(...refused: string[]) {
    const probe = vi.fn(async (_url: string, init: RequestInit) => {
        const { Authorization } = init.headers as Record<string, string>;
        const isRefused = refused.some(
            (token) => Authorization === `Bearer ${token}`
        );
        return new Response("{}", { status: isRefused ? 401 : 200 });
    });
    vi.stubGlobal("fetch", probe);
    return probe;
}

describe("GitHub App token pair on the server (ADR 0044)", () => {
    let get: ReturnType<typeof vi.fn<GitHubTokenServer["get"]>>;
    let save: ReturnType<typeof vi.fn<GitHubTokenServer["save"]>>;

    /** Restore, with the wait for other tabs played out. */
    const restore = async (refusedToken?: string) => {
        const pending = restoreGitHubAccessToken(refusedToken);
        await vi.advanceTimersByTimeAsync(HANDOFF_WAIT_MS);
        await pending;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("localStorage", createMemoryStorage());
        vi.stubGlobal("sessionStorage", createMemoryStorage());
        clearGitHubAccessToken();
        get = vi.fn<GitHubTokenServer["get"]>(async () => okAnswer("ghu_2"));
        save = vi.fn<GitHubTokenServer["save"]>(async () => "saved");
        setGitHubTokenServer({ get, save });
        stubGitHub();
    });

    afterEach(() => {
        clearGitHubAccessToken();
        setGitHubTokenServer(null);
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("sends the pair of a fresh sign-in to the server and stores no refresh token", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        await vi.advanceTimersByTimeAsync(0);

        expect(save).toHaveBeenCalledExactlyOnceWith({
            accessToken: "ghu_1",
            expiresInSec: 28_800,
            refreshToken: "ghr_1",
        });
        expect(getGitHubAccessToken()).toBe("ghu_1");
        expect(stored()).toContain("ghu_1");
        expect(stored()).not.toContain("ghr_");
    });

    it("sends the pair again after a transient failure", async () => {
        save.mockResolvedValueOnce("unavailable");
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);
        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);

        expect(save).toHaveBeenCalledTimes(2);
        expect(save).toHaveBeenLastCalledWith(
            expect.objectContaining({ refreshToken: "ghr_1" })
        );
    });

    it("does not send the pair of a user who signed out", async () => {
        save.mockResolvedValueOnce("unavailable");
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        await vi.advanceTimersByTimeAsync(0);

        clearGitHubAccessToken();
        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS * 2);

        expect(save).toHaveBeenCalledTimes(1);
    });

    it("an OAuth App token is neither saved nor refreshed", async () => {
        setGitHubAccessToken("gho_1", "user_a");

        await vi.advanceTimersByTimeAsync(2 * GITHUB_APP_TOKEN_LIFETIME_MS);

        expect(save).not.toHaveBeenCalled();
        expect(get).not.toHaveBeenCalled();
        expect(getGitHubAccessToken()).toBe("gho_1");
    });

    it("gets a token without a reload when a new browser session has none", async () => {
        const listener = vi.fn();
        const unsubscribe = subscribeGitHubAccessToken(listener);

        expect(retainGitHubAccessTokenForUser("user_a")).toBeNull();
        await restore();

        expect(getGitHubAccessToken()).toBe("ghu_2");
        expect(listener).toHaveBeenCalled();
        unsubscribe();
    });

    it("gets a token again after sign-out and sign-in to the same account", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        clearGitHubAccessToken();
        expect(getGitHubAccessToken()).toBeNull();

        retainGitHubAccessTokenForUser("user_a");
        await restore();

        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("is restoring until the server answers, then asks to reconnect", async () => {
        let answer: (value: { status: "none" }) => void = vi.fn();
        get.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    answer = resolve;
                })
        );
        retainGitHubAccessTokenForUser("user_a");

        const pending = restoreGitHubAccessToken();
        await vi.advanceTimersByTimeAsync(HANDOFF_WAIT_MS);
        expect(get).toHaveBeenCalledTimes(1);
        expect(isGitHubTokenRestoring()).toBe(true);
        answer({ status: "none" });
        await pending;

        expect(isGitHubTokenRestoring()).toBe(false);
        expect(getGitHubAccessToken()).toBeNull();
    });

    it("does not ask again on every tab focus", async () => {
        get.mockResolvedValue({ status: "none" });
        retainGitHubAccessTokenForUser("user_a");
        await restore();

        retainGitHubAccessTokenForUser("user_a");
        await restore();

        expect(get).toHaveBeenCalledTimes(1);
    });

    it("retries a restore that failed for now, tab focus in between included", async () => {
        get.mockResolvedValueOnce({ status: "unavailable" });
        retainGitHubAccessTokenForUser("user_a");
        await restore();
        expect(getGitHubAccessToken()).toBeNull();

        retainGitHubAccessTokenForUser("user_a");
        await restore();
        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);

        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("drops an answer that arrives after an account switch", async () => {
        let answer: (value: ReturnType<typeof okAnswer>) => void = vi.fn();
        get.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    answer = resolve;
                })
        );
        retainGitHubAccessTokenForUser("user_a");
        const pending = restoreGitHubAccessToken();
        await vi.advanceTimersByTimeAsync(HANDOFF_WAIT_MS);

        retainGitHubAccessTokenForUser("user_b");
        answer(okAnswer("ghu_a"));
        await pending;

        expect(getGitHubAccessToken()).toBeNull();
        expect(stored()).toBe("");
    });

    it("drops an answer for another PlotOps user", async () => {
        get.mockResolvedValueOnce(okAnswer("ghu_b", "user_b"));
        retainGitHubAccessTokenForUser("user_a");

        await restore();

        expect(getGitHubAccessToken()).toBeNull();
    });

    it("asks for a new token shortly before the current one expires", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await vi.advanceTimersByTimeAsync(
            GITHUB_APP_TOKEN_LIFETIME_MS - REFRESH_AHEAD_MS - 1000
        );
        expect(get).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1000);

        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("keeps a token that is still valid when its refresh fails for now", async () => {
        get.mockResolvedValueOnce({ status: "unavailable" });
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        await vi.advanceTimersByTimeAsync(
            GITHUB_APP_TOKEN_LIFETIME_MS - REFRESH_AHEAD_MS
        );
        expect(getGitHubAccessToken()).toBe("ghu_1");

        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);

        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("drops the token when the server has no pair any more", async () => {
        get.mockResolvedValueOnce({ status: "none" });
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await vi.advanceTimersByTimeAsync(
            GITHUB_APP_TOKEN_LIFETIME_MS - REFRESH_AHEAD_MS
        );

        expect(getGitHubAccessToken()).toBeNull();
        expect(stored()).toBe("");
    });

    it("replaces a token GitHub refused and names it to the server", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        await vi.advanceTimersByTimeAsync(0);

        const pending = restoreGitHubAccessToken("ghu_1");
        expect(getGitHubAccessToken()).toBeNull();
        await pending;

        expect(get).toHaveBeenCalledExactlyOnceWith("ghu_1");
        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("asks once when several requests report the same refused token", async () => {
        get.mockResolvedValue({ status: "none" });
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await Promise.all([
            restoreGitHubAccessToken("ghu_1"),
            restoreGitHubAccessToken("ghu_1"),
            restoreGitHubAccessToken("ghu_1"),
        ]);

        expect(get).toHaveBeenCalledTimes(1);
        expect(getGitHubAccessToken()).toBeNull();
    });

    it("keeps the current token when an older one is refused", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await restoreGitHubAccessToken("ghu_0");

        expect(get).not.toHaveBeenCalled();
        expect(getGitHubAccessToken()).toBe("ghu_1");
    });

    it("asks to reconnect after GitHub refused an OAuth App token", async () => {
        get.mockResolvedValue({ status: "none" });
        setGitHubAccessToken("gho_1", "user_a");

        await restoreGitHubAccessToken("gho_1");

        expect(getGitHubAccessToken()).toBeNull();
        expect(isGitHubTokenRestoring()).toBe(false);
    });

    it("drops a refused token when there is no server to ask", async () => {
        setGitHubTokenServer(null);
        setGitHubAccessToken("gho_1", "user_a");

        await restoreGitHubAccessToken("gho_1");

        expect(getGitHubAccessToken()).toBeNull();
    });

    it("waits a minute before replacing a second token refused in a row", async () => {
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");
        await restoreGitHubAccessToken("ghu_1");
        expect(getGitHubAccessToken()).toBe("ghu_2");
        get.mockResolvedValue(okAnswer("ghu_3"));

        await restoreGitHubAccessToken("ghu_2");

        expect(get).toHaveBeenCalledTimes(1);
        expect(getGitHubAccessToken()).toBeNull();
        expect(isGitHubTokenRestoring()).toBe(false);
        await vi.advanceTimersByTimeAsync(REFRESH_RETRY_MS);
        expect(get).toHaveBeenLastCalledWith("ghu_2");
        expect(getGitHubAccessToken()).toBe("ghu_3");
    });

    it("never shows a restored token that GitHub refuses, and reports it to the server", async () => {
        stubGitHub("ghu_revoked");
        get.mockResolvedValueOnce(okAnswer("ghu_revoked"));
        get.mockResolvedValueOnce({ status: "none" });
        const seen: unknown[] = [];
        const unsubscribe = subscribeGitHubAccessToken(() => {
            seen.push(getGitHubAccessToken());
        });
        retainGitHubAccessTokenForUser("user_a");

        await restore();
        unsubscribe();

        expect(get.mock.calls).toEqual([[undefined], ["ghu_revoked"]]);
        expect(seen).not.toContain("ghu_revoked");
        expect(getGitHubAccessToken()).toBeNull();
        expect(isGitHubTokenRestoring()).toBe(false);
    });

    it("checks a restored token once, not its replacement too", async () => {
        const probe = stubGitHub("ghu_revoked", "ghu_2");
        get.mockResolvedValueOnce(okAnswer("ghu_revoked"));
        retainGitHubAccessTokenForUser("user_a");

        await restore();

        expect(probe).toHaveBeenCalledTimes(1);
        expect(get).toHaveBeenCalledTimes(2);
        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it.each([
        ["GitHub is down", async () => new Response("{}", { status: 503 })],
        [
            "the network fails",
            async () => {
                throw new TypeError("Failed to fetch");
            },
        ],
    ])("keeps a restored token when %s during its check", async (_, probe) => {
        vi.stubGlobal("fetch", vi.fn(probe));
        retainGitHubAccessTokenForUser("user_a");

        await restore();

        expect(get).toHaveBeenCalledTimes(1);
        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("offers a reconnect after a few seconds of silence and still takes a late token", async () => {
        let answer: (value: ReturnType<typeof okAnswer>) => void = vi.fn();
        get.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    answer = resolve;
                })
        );
        const listener = vi.fn();
        retainGitHubAccessTokenForUser("user_a");
        const pending = restoreGitHubAccessToken();
        await vi.advanceTimersByTimeAsync(RESTORE_PATIENCE_MS - 1);
        expect(isGitHubTokenRestoring()).toBe(true);
        const unsubscribe = subscribeGitHubAccessToken(listener);

        await vi.advanceTimersByTimeAsync(1);

        expect(isGitHubTokenRestoring()).toBe(false);
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        answer(okAnswer("ghu_late"));
        await pending;
        expect(getGitHubAccessToken()).toBe("ghu_late");
    });

    it("asks later than the server's own margin, or it would get the same token back at once", () => {
        expect(REFRESH_AHEAD_MS).toBeLessThan(ACCESS_TOKEN_MARGIN_MS);
    });

    it("treats an expired token of a restored tab as missing", () => {
        globalThis.sessionStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                expiresAt: Date.now() - 1,
                ownerUserId: "user_a",
                token: "ghu_1",
            })
        );

        expect(retainGitHubAccessTokenForUser("user_a")).toBeNull();
        expect(stored()).toBe("");
    });

    it("moves a refresh token left by the previous build to the server", async () => {
        globalThis.sessionStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                expiresAt: Date.now() + 60 * 60 * 1000,
                ownerUserId: "user_a",
                refreshToken: "ghr_1",
                token: "ghu_1",
            })
        );

        expect(retainGitHubAccessTokenForUser("user_a")).toBe("ghu_1");

        expect(save).toHaveBeenCalledExactlyOnceWith({
            accessToken: "ghu_1",
            expiresInSec: 3600,
            refreshToken: "ghr_1",
        });
        expect(stored()).toContain("ghu_1");
        expect(stored()).not.toContain("ghr_");
    });

    it("saves the previous build's pair before asking for a token when it had expired", async () => {
        globalThis.sessionStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                expiresAt: Date.now() - 1,
                ownerUserId: "user_a",
                refreshToken: "ghr_1",
                token: "ghu_1",
            })
        );
        const calls: string[] = [];
        save.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            calls.push("saved");
            return "saved";
        });
        get.mockImplementation(async () => {
            calls.push("get");
            return okAnswer("ghu_2");
        });

        retainGitHubAccessTokenForUser("user_a");
        const pending = restoreGitHubAccessToken();
        await vi.advanceTimersByTimeAsync(2000);
        await pending;

        expect(calls).toEqual(["saved", "get"]);
        expect(getGitHubAccessToken()).toBe("ghu_2");
    });
});

describe("GitHub App token across tabs", () => {
    let peer: BroadcastChannel;
    let received: unknown[];

    beforeEach(() => {
        vi.stubGlobal("localStorage", createMemoryStorage());
        vi.stubGlobal("sessionStorage", createMemoryStorage());
        clearGitHubAccessToken();
        received = [];
        peer = new BroadcastChannel(CHANNEL_NAME);
        peer.addEventListener("message", (event) => {
            received.push(event.data);
        });
    });

    afterEach(async () => {
        peer.close();
        await drainMessages();
        setGitHubTokenServer(null);
        vi.unstubAllGlobals();
    });

    it("hands over the access token and its expiry, never the refresh token", async () => {
        setGitHubTokenServer({
            get: async () => ({ status: "none" }),
            save: async () => "saved",
        });
        setGitHubAccessToken("ghu_1", "user_a", "ghr_1");

        await vi.waitFor(() => {
            expect(received).toContainEqual({
                expiresAt: expect.any(Number),
                token: "ghu_1",
                type: "token",
                userId: "user_a",
            });
        });
        expect(JSON.stringify(received)).not.toContain("ghr_");
    });

    it("takes another tab's token without asking the server", async () => {
        stubGitHub();
        const get = vi.fn<GitHubTokenServer["get"]>();
        setGitHubTokenServer({ get, save: async () => "saved" });
        peer.addEventListener("message", (event) => {
            const data = event.data as { type: string };
            if (data.type === "request") {
                peer.postMessage({
                    expiresAt: Date.now() + GITHUB_APP_TOKEN_LIFETIME_MS,
                    token: "ghu_peer",
                    type: "token",
                    userId: "user_a",
                });
            }
        });

        retainGitHubAccessTokenForUser("user_a");
        await restoreGitHubAccessToken();

        expect(getGitHubAccessToken()).toBe("ghu_peer");
        expect(get).not.toHaveBeenCalled();
    });

    it("asks the server when GitHub refuses another tab's token", async () => {
        stubGitHub("ghu_peer");
        const get = vi.fn<GitHubTokenServer["get"]>(async () =>
            okAnswer("ghu_2")
        );
        setGitHubTokenServer({ get, save: async () => "saved" });
        peer.addEventListener("message", (event) => {
            const data = event.data as { type: string };
            if (data.type === "request") {
                peer.postMessage({
                    token: "ghu_peer",
                    type: "token",
                    userId: "user_a",
                });
            }
        });

        retainGitHubAccessTokenForUser("user_a");
        await restoreGitHubAccessToken();

        expect(get).toHaveBeenCalledExactlyOnceWith("ghu_peer");
        expect(getGitHubAccessToken()).toBe("ghu_2");
    });

    it("after a refusal takes a new token from another tab, not the refused one again", async () => {
        setGitHubTokenServer({
            get: async () => ({ status: "none" }),
            save: async () => "saved",
        });
        setGitHubAccessToken("ghu_refused", "user_a");
        await restoreGitHubAccessToken("ghu_refused");
        const seen: unknown[] = [];
        const unsubscribe = subscribeGitHubAccessToken(() => {
            seen.push(getGitHubAccessToken());
        });

        peer.postMessage({
            token: "ghu_refused",
            type: "token",
            userId: "user_a",
        });
        peer.postMessage({
            token: "ghu_next",
            type: "token",
            userId: "user_a",
        });

        await vi.waitFor(() => {
            expect(getGitHubAccessToken()).toBe("ghu_next");
        });
        expect(seen).not.toContain("ghu_refused");
        unsubscribe();
    });
});
