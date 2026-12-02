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
 *
 * A GitHub App user token (TASK-180) expires after 8 h and comes with a
 * single-use refresh token. Both live here, side by side, for the same
 * browser session. Shortly before expiry the tab refreshes the pair through
 * the `github-token-refresh` Edge Function (only it holds the App's client
 * secret) and hands the new pair to the other tabs. A Web Lock lets one tab
 * refresh at a time, because a spent refresh token never works again.
 */
const STORAGE_KEY = "plotops_github_provider_token";
const CHANNEL_NAME = "plotops_github_provider_token";
const GITHUB_USER_URL = "https://api.github.com/user";
const REFRESH_LOCK_NAME = "plotops_github_token_refresh";
/** GitHub App user tokens live 8 h; GitHub does not tell us more at sign-in. */
export const GITHUB_APP_TOKEN_LIFETIME_MS = 8 * 60 * 60 * 1000;
/** Refresh this long before expiry, so requests never meet a dead token. */
export const REFRESH_AHEAD_MS = 10 * 60 * 1000;
/** After a transient refresh failure (network, GitHub down), try again. */
export const REFRESH_RETRY_MS = 60 * 1000;
/** How long a tab whose refresh token was spent waits for another tab's pair. */
export const HANDOFF_WAIT_MS = 1500;

export type GitHubTokenRefresher = (
    refreshToken: string
) => Promise<GitHubTokenRefreshResult>;

export type GitHubTokenRefreshResult =
    | {
          accessToken: string;
          expiresInSec: number;
          refreshToken: string;
          status: "refreshed";
      }
    | { status: "rejected" | "unavailable" };

type StoredToken = {
    /** Epoch ms; only for GitHub App tokens, which expire. */
    expiresAt?: number;
    ownerUserId: string;
    /** GitHub App refresh token (`ghr_…`); absent for OAuth App tokens. */
    refreshToken?: string;
    token: string;
};

type TokenMessage =
    | (Omit<StoredToken, "ownerUserId"> & { type: "token"; userId: string })
    | { type: "request"; userId: string };

let memoryToken: null | string = null;
let memoryOwnerUserId: null | string = null;
let memoryRefreshToken: null | string = null;
let memoryExpiresAt: null | number = null;
let refresher: GitHubTokenRefresher | null = null;
let refreshTimer: null | ReturnType<typeof setTimeout> = null;
let refreshInFlight: null | Promise<null | string> = null;
/** PlotOps user this tab is signed in as — the only owner it adopts tokens for. */
let activeUserId: null | string = null;
let channel: BroadcastChannel | null | undefined;
const listeners = new Set<() => void>();

// Do not hydrate from storage at import time — only restore after
// retainGitHubAccessTokenForUser(currentUserId) / setGitHubAccessToken.

export function clearGitHubAccessToken() {
    activeUserId = null;
    dropToken();
}

export function getGitHubAccessToken(): null | string {
    return memoryToken;
}

export function getGitHubAccessTokenOwnerId(): null | string {
    return memoryOwnerUserId;
}

/** True while the cached token is a GitHub App token that can be refreshed. */
export function hasGitHubRefreshToken(): boolean {
    return memoryRefreshToken !== null;
}

/**
 * Trade the refresh token for a new pair (GitHub App tokens only). Resolves
 * to the token to use, or `null` when there is none: no refresh token, a
 * transient failure (retried on a timer), or a refresh token GitHub refused,
 * which also drops the token so the reconnect prompt shows.
 */
export function refreshGitHubAccessToken(): Promise<null | string> {
    refreshInFlight ??= runRefresh().finally(() => {
        refreshInFlight = null;
    });
    return refreshInFlight;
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

/**
 * Store a token fresh from GitHub sign-in or reconnect. Pass the session's
 * `provider_refresh_token` for a GitHub App token, so it can be refreshed.
 */
export function setGitHubAccessToken(
    token: string,
    ownerUserId: string,
    refreshToken?: null | string
) {
    activeUserId = ownerUserId;
    if (memoryToken === token && memoryOwnerUserId === ownerUserId) {
        writeStoredToken(currentStoredToken());
        return;
    }
    const pair: StoredToken = refreshToken
        ? {
              expiresAt: Date.now() + GITHUB_APP_TOKEN_LIFETIME_MS,
              ownerUserId,
              refreshToken,
              token,
          }
        : { ownerUserId, token };
    adoptToken(pair);
    broadcastToken(pair);
}

/** Wired once at app start (`auth-provider`) to the Edge Function call. */
export function setGitHubTokenRefresher(next: GitHubTokenRefresher | null) {
    refresher = next;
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

function adoptToken(pair: StoredToken) {
    memoryToken = pair.token;
    memoryOwnerUserId = pair.ownerUserId;
    memoryRefreshToken = pair.refreshToken ?? null;
    memoryExpiresAt = pair.expiresAt ?? null;
    writeStoredToken(pair);
    scheduleRefresh();
    notifyListeners();
}

function broadcastToken(pair: StoredToken) {
    const { ownerUserId, ...rest } = pair;
    postMessage({ ...rest, type: "token", userId: ownerUserId });
}

function cancelScheduledRefresh() {
    if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
    }
}

function currentStoredToken(): null | StoredToken {
    if (!memoryToken || !memoryOwnerUserId) return null;
    return {
        ownerUserId: memoryOwnerUserId,
        token: memoryToken,
        ...(memoryRefreshToken ? { refreshToken: memoryRefreshToken } : {}),
        ...(memoryExpiresAt === null ? {} : { expiresAt: memoryExpiresAt }),
    };
}

/** Forget the token (memory + storage) but stay bound to the active user. */
function dropToken() {
    const hadToken = memoryToken !== null || readStoredToken() !== null;
    memoryToken = null;
    memoryOwnerUserId = null;
    memoryRefreshToken = null;
    memoryExpiresAt = null;
    cancelScheduledRefresh();
    writeStoredToken(null);
    if (hadToken) {
        notifyListeners();
    }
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
        const current = currentStoredToken();
        if (current && current.ownerUserId === message.userId) {
            broadcastToken(current);
        }
        return;
    }

    if (message.userId !== activeUserId || message.token === memoryToken) {
        return;
    }
    adoptToken({
        ...parseRefreshFields(message),
        ownerUserId: message.userId,
        token: message.token,
    });
}

function hydrateFromStorage() {
    const stored = readStoredToken() ?? migrateLegacyLocalToken();
    memoryToken = stored?.token ?? null;
    memoryOwnerUserId = stored?.ownerUserId ?? null;
    memoryRefreshToken = stored?.refreshToken ?? null;
    memoryExpiresAt = stored?.expiresAt ?? null;
    scheduleRefresh();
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
    const record = data as Record<string, unknown>;
    const { token, type, userId } = record;
    if (typeof userId !== "string" || userId.length === 0) return null;
    if (type === "request") return { type, userId };
    if (type === "token" && typeof token === "string" && token.length > 0) {
        return { ...parseRefreshFields(record), token, type, userId };
    }
    return null;
}

/** Optional GitHub App fields; both or neither. */
function parseRefreshFields(
    record: Record<string, unknown>
): Pick<StoredToken, "expiresAt" | "refreshToken"> {
    const { expiresAt, refreshToken } = record;
    if (
        typeof refreshToken === "string" &&
        refreshToken.length > 0 &&
        typeof expiresAt === "number" &&
        Number.isFinite(expiresAt)
    ) {
        return { expiresAt, refreshToken };
    }
    return {};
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
            return {
                ...parseRefreshFields(parsed as Record<string, unknown>),
                ownerUserId: parsed.ownerUserId,
                token: parsed.token,
            };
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

async function runRefresh(): Promise<null | string> {
    const startToken = memoryToken;
    const owner = memoryOwnerUserId;
    if (!startToken || !owner || !memoryRefreshToken || !refresher) {
        return null;
    }
    return withRefreshLock(async () => {
        // Another tab refreshed while this one waited for the lock.
        if (memoryToken !== startToken) return memoryToken;
        const refreshToken = memoryRefreshToken;
        if (!refreshToken || !refresher) return null;

        const result = await refresher(refreshToken);
        // Signed out, switched account or adopted another tab's pair meanwhile.
        if (memoryToken !== startToken || memoryOwnerUserId !== owner) {
            return memoryToken;
        }

        if (result.status === "refreshed") {
            const pair: StoredToken = {
                expiresAt: Date.now() + result.expiresInSec * 1000,
                ownerUserId: owner,
                refreshToken: result.refreshToken,
                token: result.accessToken,
            };
            adoptToken(pair);
            broadcastToken(pair);
            return pair.token;
        }
        if (result.status === "unavailable") {
            scheduleRefresh(REFRESH_RETRY_MS);
            return null;
        }
        // Rejected: maybe another tab spent this refresh token a moment ago
        // and its new pair is still on the way.
        if (await waitForHandoff(owner, startToken)) return memoryToken;
        if (memoryToken === startToken) dropToken();
        return null;
    });
}

/**
 * Arm the refresh timer for the current pair: `REFRESH_AHEAD_MS` before
 * expiry, or after `delayMs` when retrying a failed refresh.
 */
function scheduleRefresh(delayMs?: number) {
    cancelScheduledRefresh();
    if (memoryExpiresAt === null || !memoryRefreshToken) return;
    const delay =
        delayMs ?? Math.max(0, memoryExpiresAt - REFRESH_AHEAD_MS - Date.now());
    refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void refreshGitHubAccessToken();
    }, delay);
    // Node (Vitest) would otherwise wait for the timer before exiting.
    (refreshTimer as { unref?: () => void }).unref?.();
}

/** Ask the other tabs for their pair; true once a different token arrives. */
function waitForHandoff(userId: string, previousToken: string) {
    return new Promise<boolean>((resolve) => {
        const check = () => {
            if (memoryToken !== previousToken) finish(true);
        };
        const timer = setTimeout(() => finish(false), HANDOFF_WAIT_MS);
        function finish(handedOver: boolean) {
            clearTimeout(timer);
            listeners.delete(check);
            resolve(handedOver);
        }
        listeners.add(check);
        postMessage({ type: "request", userId });
    });
}

/** One refresh at a time across the browser's tabs, where Web Locks exist. */
async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
    const locks = (globalThis.navigator as Navigator | undefined)?.locks;
    if (!locks) return task();
    return locks.request(REFRESH_LOCK_NAME, task);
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
