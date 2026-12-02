import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    clearGitHubAccessToken,
    getGitHubAccessToken,
    getGitHubAccessTokenOwnerId,
    retainGitHubAccessTokenForUser,
    setGitHubAccessToken,
    subscribeGitHubAccessToken,
    validateGitHubAccessToken,
} from "@/features/auth/model/github-token";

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

    afterEach(() => {
        peer.close();
        clearGitHubAccessToken();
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
