/**
 * GitHub access token — the client-side source of truth.
 *
 * Lives in memory and in **sessionStorage** (TASK-169 / SEC-5): it survives a
 * reload of the tab but is never written to localStorage, so it is gone once
 * the browser session ends instead of waiting there for a future XSS. Tabs
 * of the same browser hand it over through a BroadcastChannel: a new tab
 * without a token asks, a tab that holds one for the same PlotOps user
 * answers. A fresh token (GitHub sign-in / reconnect) is pushed to the other
 * tabs as well.
 *
 * A GitHub App user token expires after 8 h and comes with a single-use
 * refresh token. The pair goes to the server once, right after the sign-in
 * (`GitHubTokenServer`, ADR 0044); this module keeps the access token only.
 * With no token (a new browser session, a new PlotOps sign-in) or shortly
 * before expiry it asks the server for the current one. The server refreshes,
 * one device at a time; the Web Lock here only saves calls between tabs.
 *
 * An OAuth App token has no refresh token and no expiry: nothing is saved and
 * nothing is scheduled for it.
 */
const STORAGE_KEY = "plotops_github_provider_token";
const CHANNEL_NAME = "plotops_github_provider_token";
const GITHUB_USER_URL = "https://api.github.com/user";
const REFRESH_LOCK_NAME = "plotops_github_token_refresh";
/** GitHub App user tokens live 8 h; GitHub does not tell us more at sign-in. */
export const GITHUB_APP_TOKEN_LIFETIME_MS = 8 * 60 * 60 * 1000;
/**
 * Ask for a new token this long before expiry. Must stay below the server's
 * own margin (`ACCESS_TOKEN_MARGIN_MS`, 10 min), or it answers with the same
 * token again.
 */
export const REFRESH_AHEAD_MS = 9.75 * 60 * 1000;
/** After a transient failure (network, GitHub down), try again. */
export const REFRESH_RETRY_MS = 60 * 1000;
/** How long a tab without a token waits for another tab before the server. */
export const HANDOFF_WAIT_MS = 200;
/**
 * How long the page waits for a restore before it offers a reconnect. The
 * request goes on after that, and its token is still taken.
 */
export const RESTORE_PATIENCE_MS = 5000;
/** The check of a restored token must not hold the Web Lock for long. */
const CHECK_TIMEOUT_MS = 10_000;

export type GitHubTokenAnswer =
    | {
          accessToken: string;
          expiresInSec: number;
          ownerUserId: string;
          status: "ok";
      }
    /** `none`: the user has to reconnect. `unavailable`: ask again later. */
    | { status: "none" | "unavailable" };

/** The `github-token-refresh` Edge Function, as this module needs it. */
export type GitHubTokenServer = {
    /** `refusedToken`: GitHub answered 401 to it, so do not return it again. */
    get: (refusedToken?: string) => Promise<GitHubTokenAnswer>;
    save: (
        pair: GitHubTokenPair
    ) => Promise<"refused" | "saved" | "unavailable">;
};

type GitHubTokenPair = {
    accessToken: string;
    expiresInSec: number;
    refreshToken: string;
};

/** A pair on its way to the server; its refresh token is in memory only. */
type PendingSave = StoredToken & { expiresAt: number; refreshToken: string };

type StoredToken = {
    /** Epoch ms; only for GitHub App tokens, which expire. */
    expiresAt?: number;
    ownerUserId: string;
    token: string;
};

type TokenMessage =
    | (Omit<StoredToken, "ownerUserId"> & { type: "token"; userId: string })
    | { type: "request"; userId: string };

let memoryToken: null | string = null;
let memoryOwnerUserId: null | string = null;
let memoryExpiresAt: null | number = null;
let server: GitHubTokenServer | null = null;
let requestTimer: null | ReturnType<typeof setTimeout> = null;
let requestInFlight: null | { promise: Promise<void>; userId: string } = null;
let pendingSave: null | PendingSave = null;
let saveInFlight: null | Promise<void> = null;
let saveTimer: null | ReturnType<typeof setTimeout> = null;
let restoring = false;
let patienceTimer: null | ReturnType<typeof setTimeout> = null;
/** The replacement of a refused token that is under way. */
let replacement: null | { promise: Promise<void>; token: string } = null;
/** The last token GitHub answered 401 to, and when we heard of it. */
let lastRefusal: null | { at: number; token: string } = null;
/** When the server was last asked on behalf of a tab without a token. */
let restoreAskedAt: null | number = null;
/** PlotOps user this tab is signed in as — the only owner it adopts tokens for. */
let activeUserId: null | string = null;
let channel: BroadcastChannel | null | undefined;
const listeners = new Set<() => void>();

// Do not hydrate from storage at import time — only restore after
// retainGitHubAccessTokenForUser(currentUserId) / setGitHubAccessToken.

/** Forget the token in this browser. The pair on the server stays. */
export function clearGitHubAccessToken() {
    setActiveUser(null);
    dropToken();
}

export function getGitHubAccessToken(): null | string {
    return memoryToken;
}

export function getGitHubAccessTokenOwnerId(): null | string {
    return memoryOwnerUserId;
}

/**
 * True while a tab without a token is asking for one, for `RESTORE_PATIENCE_MS`
 * at most: no reconnect prompt yet.
 */
export function isGitHubTokenRestoring(): boolean {
    return restoring;
}

/**
 * Get a token for a user this browser has none for: from another tab, else
 * from the pair on the server. The token arrives through
 * `subscribeGitHubAccessToken`. Pass the token GitHub answered 401 to and it
 * is dropped at once, then replaced; without a replacement (an OAuth App
 * token has none) the user has to reconnect. Several requests may report the
 * same token: they share one replacement.
 */
export function restoreGitHubAccessToken(refusedToken?: string): Promise<void> {
    if (refusedToken === undefined) return restoreMissingToken();
    if (memoryToken !== refusedToken) {
        return replacement?.token === refusedToken
            ? replacement.promise
            : Promise.resolve();
    }
    const current = {
        promise: replaceRefusedToken(refusedToken).finally(() => {
            if (replacement === current) replacement = null;
        }),
        token: refusedToken,
    };
    replacement = current;
    return current.promise;
}

/**
 * Keep the cached provider token only when it belongs to `userId` and has not
 * expired. Otherwise clear memory + storage (account switch / unbound legacy).
 * With nothing cached, asks the other open tabs; an answer arrives later
 * through `subscribeGitHubAccessToken`.
 */
export function retainGitHubAccessTokenForUser(userId: string): null | string {
    setActiveUser(userId);
    if (memoryToken === null) hydrateFromStorage(userId);

    if (
        !memoryToken ||
        memoryOwnerUserId !== userId ||
        (memoryExpiresAt !== null && memoryExpiresAt <= Date.now())
    ) {
        // Without a token there may be a retry on the timer: leave it armed.
        if (memoryToken !== null) dropToken();
        postMessage({ type: "request", userId });
        return null;
    }
    return memoryToken;
}

/**
 * Store a token fresh from GitHub sign-in or reconnect. Pass the session's
 * `provider_refresh_token` for a GitHub App token: the pair is saved on the
 * server, and the refresh token is forgotten here once it is.
 */
export function setGitHubAccessToken(
    token: string,
    ownerUserId: string,
    refreshToken?: null | string
) {
    setActiveUser(ownerUserId);
    if (memoryToken === token && memoryOwnerUserId === ownerUserId) {
        writeStoredToken(currentStoredToken());
        return;
    }
    if (!refreshToken) {
        adoptToken({ ownerUserId, token });
        broadcastToken({ ownerUserId, token });
        return;
    }
    const stored = {
        expiresAt: Date.now() + GITHUB_APP_TOKEN_LIFETIME_MS,
        ownerUserId,
        token,
    };
    adoptToken(stored);
    broadcastToken(stored);
    startSave({ ...stored, refreshToken });
}

/** Wired once at app start (`auth-provider`) to the Edge Function calls. */
export function setGitHubTokenServer(next: GitHubTokenServer | null) {
    server = next;
    if (next && pendingSave) void flushSave();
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

        // Keep cached token on transient/non-auth failures (5xx, network-ish ok:false).
        return response.status !== 401;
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
    memoryExpiresAt = pair.expiresAt ?? null;
    writeStoredToken(pair);
    endRestoring();
    scheduleRefresh();
    notifyListeners();
}

/**
 * The server's answer, checked once against GitHub: after the user revoked the
 * App the stored token still looks valid. A refused one is reported back, and
 * the second answer stands: the server checks a token it has just refreshed.
 */
async function askServer(source: GitHubTokenServer, refusedToken?: string) {
    const answer = await source.get(refusedToken);
    if (
        answer.status !== "ok" ||
        (await validateGitHubAccessToken(
            answer.accessToken,
            AbortSignal.timeout(CHECK_TIMEOUT_MS)
        ))
    ) {
        return { answer, refusedToken };
    }
    return {
        answer: await source.get(answer.accessToken),
        refusedToken: answer.accessToken,
    };
}

function broadcastToken(pair: StoredToken) {
    const { ownerUserId, ...rest } = pair;
    postMessage({ ...rest, type: "token", userId: ownerUserId });
}

function cancelScheduledRequest() {
    if (requestTimer !== null) {
        clearTimeout(requestTimer);
        requestTimer = null;
    }
}

function currentStoredToken(): null | StoredToken {
    if (!memoryToken || !memoryOwnerUserId) return null;
    return {
        ownerUserId: memoryOwnerUserId,
        token: memoryToken,
        ...(memoryExpiresAt === null ? {} : { expiresAt: memoryExpiresAt }),
    };
}

/** Forget the token (memory + storage) but stay bound to the active user. */
function dropToken() {
    const hadToken = memoryToken !== null || readStoredToken() !== null;
    memoryToken = null;
    memoryOwnerUserId = null;
    memoryExpiresAt = null;
    cancelScheduledRequest();
    writeStoredToken(null);
    if (hadToken) {
        notifyListeners();
    }
}

function endRestoring() {
    restoring = false;
    if (patienceTimer !== null) clearTimeout(patienceTimer);
    patienceTimer = null;
}

/** Send the pending pair; on a transient failure keep it and try again. */
function flushSave(): Promise<void> {
    saveInFlight ??= sendPendingSave().finally(() => {
        saveInFlight = null;
    });
    return saveInFlight;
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

    if (
        message.userId !== activeUserId ||
        message.token === memoryToken ||
        message.token === lastRefusal?.token
    ) {
        return;
    }
    adoptToken({
        ...parseExpiry(message),
        ownerUserId: message.userId,
        token: message.token,
    });
}

function hydrateFromStorage(userId: string) {
    const saved = takeRefreshTokenFromStorage();
    const stored = readStoredToken() ?? migrateLegacyLocalToken();
    memoryToken = stored?.token ?? null;
    memoryOwnerUserId = stored?.ownerUserId ?? null;
    memoryExpiresAt = stored?.expiresAt ?? null;
    if (stored) scheduleRefresh();
    if (saved?.ownerUserId === userId) startSave(saved);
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

function parseExpiry(
    record: Record<string, unknown>
): Pick<StoredToken, "expiresAt"> {
    const { expiresAt } = record;
    return typeof expiresAt === "number" && Number.isFinite(expiresAt)
        ? { expiresAt }
        : {};
}

function parseMessage(data: unknown): null | TokenMessage {
    if (!data || typeof data !== "object") return null;
    const record = data as Record<string, unknown>;
    const { token, type, userId } = record;
    if (typeof userId !== "string" || userId.length === 0) return null;
    if (type === "request") return { type, userId };
    if (type === "token" && typeof token === "string" && token.length > 0) {
        return { ...parseExpiry(record), token, type, userId };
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
            return {
                ...parseExpiry(parsed),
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

async function replaceRefusedToken(refusedToken: string) {
    const userId = activeUserId;
    if (!userId || memoryToken !== refusedToken) return;
    const inARow =
        lastRefusal !== null && Date.now() - lastRefusal.at < REFRESH_RETRY_MS;
    lastRefusal = { at: Date.now(), token: refusedToken };
    if (!server) {
        dropToken();
        return;
    }
    // A replacement refused as well: do not spend one token after another.
    if (inARow) {
        dropToken();
        scheduleRequest(REFRESH_RETRY_MS, refusedToken);
        return;
    }
    restoreAskedAt = Date.now();
    // Before the drop, so no reconnect prompt shows in between.
    setRestoring(true);
    dropToken();
    try {
        // A request already running does not know this token was refused.
        if (requestInFlight?.userId === userId) await requestInFlight.promise;
        if (activeUserId === userId && memoryToken === null) {
            await requestToken(refusedToken);
        }
    } finally {
        if (activeUserId === userId) setRestoring(false);
    }
}

/**
 * Ask the server for the current token, once at a time per user. The answer
 * counts only if the tab still has the same user and no newer token.
 */
function requestToken(refusedToken?: string): Promise<void> {
    const userId = activeUserId;
    if (!userId) return Promise.resolve();
    if (requestInFlight?.userId === userId) return requestInFlight.promise;
    const request = {
        promise: runRequest(userId, refusedToken).finally(() => {
            if (requestInFlight === request) requestInFlight = null;
        }),
        userId,
    };
    requestInFlight = request;
    return request.promise;
}

async function restoreMissingToken() {
    const userId = activeUserId;
    if (!userId || !server || memoryToken !== null) return;
    // Supabase repeats SIGNED_IN on every tab focus; do not ask each time.
    if (
        restoreAskedAt !== null &&
        Date.now() - restoreAskedAt < REFRESH_RETRY_MS
    ) {
        return;
    }
    if (restoreAskedAt === null) setRestoring(true);
    restoreAskedAt = Date.now();
    try {
        const handedOver = await waitForHandoff(userId);
        if (activeUserId !== userId) return;
        if (handedOver === null) {
            await requestToken();
        } else if (
            !(await validateGitHubAccessToken(
                handedOver,
                AbortSignal.timeout(CHECK_TIMEOUT_MS)
            ))
        ) {
            await restoreGitHubAccessToken(handedOver);
        }
    } finally {
        if (activeUserId === userId) setRestoring(false);
    }
}

async function runRequest(userId: string, refusedToken?: string) {
    const startToken = memoryToken;
    const isStale = () =>
        activeUserId !== userId ||
        (memoryToken !== null && memoryToken !== startToken);

    await withRefreshLock(async () => {
        // The server cannot know a pair that has not reached it yet.
        if (pendingSave) await flushSave();
        // Another tab handed its token over while this one waited.
        if (isStale() || !server) return;

        const { answer, refusedToken: refused } = pendingSave
            ? { answer: { status: "unavailable" } as const, refusedToken }
            : await askServer(server, refusedToken);
        if (isStale()) return;

        if (answer.status === "ok") {
            // The session switched accounts under a request already sent.
            if (answer.ownerUserId !== userId) return;
            const stored = {
                expiresAt: Date.now() + answer.expiresInSec * 1000,
                ownerUserId: userId,
                token: answer.accessToken,
            };
            adoptToken(stored);
            broadcastToken(stored);
        } else if (answer.status === "unavailable") {
            scheduleRequest(REFRESH_RETRY_MS, refused);
        } else if (memoryToken !== null) {
            dropToken();
        }
    });
}

/** Arm the timer for the current token, `REFRESH_AHEAD_MS` before expiry. */
function scheduleRefresh() {
    cancelScheduledRequest();
    if (memoryExpiresAt === null) return;
    scheduleRequest(
        Math.max(0, memoryExpiresAt - REFRESH_AHEAD_MS - Date.now())
    );
}

function scheduleRequest(delayMs: number, refusedToken?: string) {
    cancelScheduledRequest();
    requestTimer = setTimeout(() => {
        requestTimer = null;
        void requestToken(refusedToken);
    }, delayMs);
    // Node (Vitest) would otherwise wait for the timer before exiting.
    (requestTimer as { unref?: () => void }).unref?.();
}

async function sendPendingSave() {
    const save = pendingSave;
    if (!save || !server) return;
    const result = await server.save({
        accessToken: save.token,
        expiresInSec: Math.max(
            0,
            Math.floor((save.expiresAt - Date.now()) / 1000)
        ),
        refreshToken: save.refreshToken,
    });
    // Signed out, or a newer sign-in took its place.
    if (pendingSave !== save) {
        if (pendingSave) await sendPendingSave();
        return;
    }
    if (result !== "unavailable") {
        pendingSave = null;
        return;
    }
    saveTimer = setTimeout(() => void flushSave(), REFRESH_RETRY_MS);
    (saveTimer as { unref?: () => void }).unref?.();
}

/** A different user starts clean: nothing of the previous one is asked or sent. */
function setActiveUser(userId: null | string) {
    if (activeUserId === userId) return;
    activeUserId = userId;
    pendingSave = null;
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = null;
    restoreAskedAt = null;
    lastRefusal = null;
    cancelScheduledRequest();
    setRestoring(false);
}

function setRestoring(next: boolean) {
    if (restoring === next) return;
    endRestoring();
    if (next) {
        restoring = true;
        patienceTimer = setTimeout(
            () => setRestoring(false),
            RESTORE_PATIENCE_MS
        );
        // Node (Vitest) would otherwise wait for the timer before exiting.
        (patienceTimer as { unref?: () => void }).unref?.();
    }
    notifyListeners();
}

function startSave(save: PendingSave) {
    pendingSave = save;
    void flushSave();
}

/**
 * Builds before ADR 0044 kept the refresh token next to the access token.
 * Take it out of sessionStorage, so it can move to the server.
 */
function takeRefreshTokenFromStorage(): null | PendingSave {
    try {
        const raw = globalThis.sessionStorage.getItem(STORAGE_KEY);
        const stored = parseStoredToken(raw);
        if (!raw || !stored?.expiresAt) return null;
        const { refreshToken } = JSON.parse(raw) as { refreshToken?: unknown };
        if (typeof refreshToken !== "string" || !refreshToken) return null;
        writeStoredToken(stored);
        return { ...stored, expiresAt: stored.expiresAt, refreshToken };
    } catch {
        return null;
    }
}

/** Ask the other tabs for their token; `null` when none has one. */
function waitForHandoff(userId: string) {
    return new Promise<null | string>((resolve) => {
        const check = () => {
            if (memoryToken !== null) finish(memoryToken);
        };
        const timer = setTimeout(() => finish(null), HANDOFF_WAIT_MS);
        function finish(handedOver: null | string) {
            clearTimeout(timer);
            listeners.delete(check);
            resolve(handedOver);
        }
        listeners.add(check);
        postMessage({ type: "request", userId });
    });
}

/** One request at a time across the browser's tabs, where Web Locks exist. */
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
