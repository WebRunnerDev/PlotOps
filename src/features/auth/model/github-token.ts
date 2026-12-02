/**
 * GitHub provider token (`repo` scope) — the client-side source of truth.
 *
 * Lives in memory and in **sessionStorage** (TASK-169 / SEC-5): it survives a
 * reload of the tab but is never written to localStorage, so it is gone once
 * the browser session ends instead of waiting there for a future XSS. Tabs
 * of the same browser hand it over through a BroadcastChannel: a new tab
 * without a token asks, a tab that holds one for the same PlotOps user
 * answers. A fresh token (GitHub sign-in / reconnect) is pushed to the other
 * tabs as well.
 */
const STORAGE_KEY = "plotops_github_provider_token";
const CHANNEL_NAME = "plotops_github_provider_token";
const GITHUB_USER_URL = "https://api.github.com/user";

type StoredToken = {
    ownerUserId: string;
    token: string;
};

type TokenMessage =
    | { token: string; type: "token"; userId: string }
    | { type: "request"; userId: string };

let memoryToken: null | string = null;
let memoryOwnerUserId: null | string = null;
/** PlotOps user this tab is signed in as — the only owner it adopts tokens for. */
let activeUserId: null | string = null;
let channel: BroadcastChannel | null | undefined;
const listeners = new Set<() => void>();

// Do not hydrate from storage at import time — only restore after
// retainGitHubAccessTokenForUser(currentUserId) / setGitHubAccessToken.

export function clearGitHubAccessToken() {
    const hadToken = memoryToken !== null || readStoredToken() !== null;
    memoryToken = null;
    memoryOwnerUserId = null;
    activeUserId = null;
    writeStoredToken(null);
    if (hadToken) {
        notifyListeners();
    }
}

export function getGitHubAccessToken(): null | string {
    return memoryToken;
}

export function getGitHubAccessTokenOwnerId(): null | string {
    return memoryOwnerUserId;
}

/**
 * Keep the cached provider token only when it belongs to `userId`.
 * Otherwise clear memory + storage (account switch / unbound legacy).
 * With nothing cached, asks the other open tabs; an answer arrives later
 * through `subscribeGitHubAccessToken`.
 */
export function retainGitHubAccessTokenForUser(userId: string): null | string {
    if (memoryToken === null) {
        hydrateFromStorage();
    }

    if (!memoryToken || memoryOwnerUserId !== userId) {
        clearGitHubAccessToken();
        activeUserId = userId;
        postMessage({ type: "request", userId });
        return null;
    }

    activeUserId = userId;
    return memoryToken;
}

export function setGitHubAccessToken(token: string, ownerUserId: string) {
    activeUserId = ownerUserId;
    if (memoryToken === token && memoryOwnerUserId === ownerUserId) {
        writeStoredToken({ ownerUserId, token });
        return;
    }
    adoptToken(token, ownerUserId);
    postMessage({ token, type: "token", userId: ownerUserId });
}

export function subscribeGitHubAccessToken(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Probe GitHub; false only when GitHub rejects the token (401). */
export async function validateGitHubAccessToken(
    token: string,
    signal?: AbortSignal
): Promise<boolean> {
    try {
        const response = await fetch(GITHUB_USER_URL, {
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${token}`,
                "X-GitHub-Api-Version": "2022-11-28",
            },
            signal,
        });

        if (response.status === 401) {
            return false;
        }

        // Keep cached token on transient/non-auth failures (5xx, network-ish ok:false).
        return true;
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
            return true;
        }
        return true;
    }
}

function adoptToken(token: string, ownerUserId: string) {
    memoryToken = token;
    memoryOwnerUserId = ownerUserId;
    writeStoredToken({ ownerUserId, token });
    notifyListeners();
}

/** Lazily opened; `null` where BroadcastChannel does not exist (SSG). */
function getChannel(): BroadcastChannel | null {
    if (channel !== undefined) return channel;
    if (typeof BroadcastChannel === "undefined") {
        channel = null;
        return channel;
    }
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.addEventListener("message", (event: MessageEvent<unknown>) => {
        handleMessage(event.data);
    });
    // Node (Vitest) keeps the process alive for an open channel; browsers have no unref.
    (channel as { unref?: () => void }).unref?.();
    return channel;
}

function handleMessage(data: unknown) {
    const message = parseMessage(data);
    if (!message) return;

    if (message.type === "request") {
        if (memoryToken && memoryOwnerUserId === message.userId) {
            postMessage({
                token: memoryToken,
                type: "token",
                userId: message.userId,
            });
        }
        return;
    }

    if (message.userId !== activeUserId || message.token === memoryToken) {
        return;
    }
    adoptToken(message.token, message.userId);
}

function hydrateFromStorage() {
    const stored = readStoredToken() ?? migrateLegacyLocalToken();
    memoryToken = stored?.token ?? null;
    memoryOwnerUserId = stored?.ownerUserId ?? null;
}

/**
 * One-time move of a token cached in localStorage before TASK-169 into this
 * tab's sessionStorage, so the rollout does not make every user reconnect
 * GitHub. The localStorage copy is deleted either way.
 */
function migrateLegacyLocalToken(): null | StoredToken {
    try {
        const legacy = parseStoredToken(
            globalThis.localStorage.getItem(STORAGE_KEY)
        );
        globalThis.localStorage.removeItem(STORAGE_KEY);
        if (legacy) writeStoredToken(legacy);
        return legacy;
    } catch {
        return null;
    }
}

function notifyListeners() {
    for (const listener of listeners) {
        listener();
    }
}

function parseMessage(data: unknown): null | TokenMessage {
    if (!data || typeof data !== "object") return null;
    const { token, type, userId } = data as Record<string, unknown>;
    if (typeof userId !== "string" || userId.length === 0) return null;
    if (type === "request") return { type, userId };
    if (type === "token" && typeof token === "string" && token.length > 0) {
        return { token, type, userId };
    }
    return null;
}

function parseStoredToken(raw: null | string): null | StoredToken {
    if (!raw) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        if (
            parsed &&
            typeof parsed === "object" &&
            "token" in parsed &&
            "ownerUserId" in parsed &&
            typeof parsed.token === "string" &&
            typeof parsed.ownerUserId === "string" &&
            parsed.token.length > 0 &&
            parsed.ownerUserId.length > 0
        ) {
            return { ownerUserId: parsed.ownerUserId, token: parsed.token };
        }
    } catch {
        // Legacy plain-string tokens are unbound — discard.
    }
    return null;
}

function postMessage(message: TokenMessage) {
    try {
        getChannel()?.postMessage(message);
    } catch {
        // A closed channel only loses the cross-tab handoff.
    }
}

function readStoredToken(): null | StoredToken {
    try {
        const raw = globalThis.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const stored = parseStoredToken(raw);
        if (!stored) globalThis.sessionStorage.removeItem(STORAGE_KEY);
        return stored;
    } catch {
        return null;
    }
}

function writeStoredToken(payload: null | StoredToken) {
    try {
        if (payload) {
            globalThis.sessionStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(payload)
            );
        } else {
            globalThis.sessionStorage.removeItem(STORAGE_KEY);
            // Pre-TASK-169 builds cached it there; never leave a copy behind.
            globalThis.localStorage.removeItem(STORAGE_KEY);
        }
    } catch {
        // Storage may be unavailable (private mode / SSR); memory remains SoT.
    }
}
