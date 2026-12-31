import type { TokenCipher, TokenOwner } from "./token-cipher.ts";
import type { NewStoredToken, StoredToken, TokenStore } from "./token-store.ts";

import {
    fetchGithubUser,
    type GithubAppCredentials,
    refreshGithubToken,
} from "./github-user-api.ts";

/** A token with less time left than this is refreshed before it is handed out. */
const ACCESS_TOKEN_MARGIN_MS = 10 * 60 * 1000;
/** Longer than the call to GitHub plus the write that follows it. */
const REFRESH_LEASE_MS = 30_000;
/** How long a caller waits for the one that is refreshing. */
const REFRESH_WAIT_MS = 12_000;
const REFRESH_POLL_MS = 400;
const WRITE_ATTEMPTS = 3;
const WRITE_RETRY_MS = 300;

export type AccessTokenOutcome =
    | { accessToken: string; expiresAt: number; status: "ok" }
    | {
          status:
              | "account_mismatch"
              | "none"
              | "rejected"
              | "unavailable"
              | "unreadable";
      };

export type Caller = TokenOwner & { githubId: string };

export type StoredTokenDeps = {
    app: GithubAppCredentials;
    cipher: TokenCipher;
    fetchImpl: typeof fetch;
    now: () => number;
    sleep: (ms: number) => Promise<void>;
    store: TokenStore;
};

/**
 * The caller's current GitHub access token from the stored pair (ADR 0044).
 *
 * A refresh kills the previous access token on every other device, so the
 * stored token is handed out as is while it has more than
 * `ACCESS_TOKEN_MARGIN_MS` left. `refusedToken` is a token GitHub answered 401
 * to: if it is the stored one, the time left means nothing and it is refreshed.
 *
 * One caller refreshes at a time: it claims the row (`TokenStore`), the others
 * poll until the new pair is there. A claim left by a crashed caller expires.
 */
export async function currentAccessToken(
    deps: StoredTokenDeps,
    caller: Caller,
    refusedToken?: string
): Promise<AccessTokenOutcome> {
    const { cipher, now, sleep, store } = deps;
    const giveUpAt = now() + REFRESH_WAIT_MS;

    for (;;) {
        const row = await store.read(caller.userId);
        // The row dies with its identity; the check covers a stale session.
        if (row?.identityId !== caller.identityId) return { status: "none" };
        const pair = await cipher.open(row.encryptedPair, caller);
        if (!pair) {
            console.error(JSON.stringify({ reason: "stored_pair_unreadable" }));
            return { status: "unreadable" };
        }

        if (
            pair.accessToken !== refusedToken &&
            row.accessExpiresAt - now() > ACCESS_TOKEN_MARGIN_MS
        ) {
            return row.ownerVerified
                ? {
                      accessToken: pair.accessToken,
                      expiresAt: row.accessExpiresAt,
                      status: "ok",
                  }
                : verifyOwner(deps, caller, row.version, {
                      accessToken: pair.accessToken,
                      expiresAt: row.accessExpiresAt,
                  });
        }

        const outcome = await claimAndRefresh(
            deps,
            caller,
            row,
            pair.refreshToken
        );
        if (outcome) return outcome;
        if (now() >= giveUpAt) return { status: "unavailable" };
        await sleep(REFRESH_POLL_MS);
    }
}

/** `null` when another caller holds or replaced the row: read it again. */
async function claimAndRefresh(
    deps: StoredTokenDeps,
    caller: Caller,
    row: StoredToken,
    refreshToken: string
): Promise<AccessTokenOutcome | null> {
    const { app, cipher, fetchImpl, now, store } = deps;
    if (row.refreshLeaseUntil !== null && row.refreshLeaseUntil > now()) {
        return null;
    }
    const claim = await store.claimRefresh(
        caller.userId,
        row.version,
        now(),
        now() + REFRESH_LEASE_MS
    );
    if (!claim) return null;

    const refreshed = await refreshGithubToken(refreshToken, app, fetchImpl);
    if (refreshed.status === "unavailable") {
        await store.releaseRefresh(caller.userId, claim);
        return { status: "unavailable" };
    }
    if (refreshed.status === "rejected") {
        console.warn(JSON.stringify({ reason: "refresh_rejected" }));
        // Not removed: a new sign-in stored another pair in the meantime.
        return (await store.remove(caller.userId, claim))
            ? { status: "rejected" }
            : null;
    }

    // The old refresh token is spent: store the new pair before anything else.
    const expiresAt = now() + refreshed.expiresInSec * 1000;
    const written = await replaceWithRetry(deps, caller.userId, claim, {
        accessExpiresAt: expiresAt,
        encryptedPair: await cipher.seal(refreshed, caller),
        ownerVerified: false,
    });
    if (written.status === "superseded") return null;
    return verifyOwner(
        deps,
        caller,
        written.status === "written" ? written.version : null,
        { accessToken: refreshed.accessToken, expiresAt }
    );
}

async function replaceWithRetry(
    { sleep, store }: StoredTokenDeps,
    userId: string,
    claim: string,
    token: NewStoredToken
): Promise<
    { status: "failed" | "superseded" } | { status: "written"; version: string }
> {
    for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt++) {
        try {
            const version = await store.replace(userId, claim, token);
            return version
                ? { status: "written", version }
                : { status: "superseded" };
        } catch {
            if (attempt < WRITE_ATTEMPTS) await sleep(WRITE_RETRY_MS);
        }
    }
    // This caller still gets its token; the stored refresh token is spent, so
    // the next refresh ends in the reconnect prompt.
    console.error(JSON.stringify({ reason: "rotated_pair_not_stored" }));
    return { status: "failed" };
}

/**
 * Hand a token out only when GitHub says it is the caller's linked account.
 * A refresh token sent by a browser proves nothing about its owner until the
 * first token made from it is checked here.
 */
async function verifyOwner(
    { fetchImpl, store }: StoredTokenDeps,
    caller: Caller,
    version: null | string,
    token: { accessToken: string; expiresAt: number }
): Promise<AccessTokenOutcome> {
    const lookup = await fetchGithubUser(token.accessToken, fetchImpl);
    // The pair stays, still unverified: the next call checks it again.
    if (lookup.status !== "ok") return { status: "unavailable" };
    if (lookup.githubId !== caller.githubId) {
        console.warn(
            JSON.stringify({
                reason: "github_account_mismatch",
                userId: caller.userId,
            })
        );
        if (version) await store.remove(caller.userId, version);
        return { status: "account_mismatch" };
    }
    if (version) await store.markVerified(caller.userId, version);
    return { ...token, status: "ok" };
}
