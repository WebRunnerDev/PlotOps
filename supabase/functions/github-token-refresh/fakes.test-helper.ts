import type { NewStoredToken, StoredToken, TokenStore } from "./token-store.ts";

/**
 * GitHub's side of a GitHub App authorization: refresh tokens work once, and
 * a refresh kills the access token it replaces.
 */
export function createFakeGithub(accounts: Record<string, number>) {
    /** Live refresh token → the access token it came with and its account. */
    const refreshTokens = new Map<string, { access: string; id: number }>();
    const accessTokens = new Map<string, number>();
    let issued = 0;
    const state = {
        /** Answers of the token endpoint that replace the real behaviour. */
        nextRefreshAnswers: [] as (() => Response)[],
        refreshCalls: 0,
        userLookupStatus: 200,
        /** Runs between a refresh request and its answer. */
        whileRefreshing: undefined as (() => Promise<void>) | undefined,
    };
    for (const [name, id] of Object.entries(accounts)) {
        accessTokens.set(`ghu_${name}`, id);
        refreshTokens.set(`ghr_${name}`, { access: `ghu_${name}`, id });
    }

    const fetchImpl = (async (url: string, init?: RequestInit) => {
        if (url === "https://github.com/login/oauth/access_token") {
            state.refreshCalls += 1;
            const answer = state.nextRefreshAnswers.shift();
            if (answer) return answer();
            const sent = new URLSearchParams(String(init?.body));
            if (sent.get("client_secret") !== "app-secret") {
                return Response.json({ error: "incorrect_client_credentials" });
            }
            const spent = sent.get("refresh_token") ?? "";
            const grant = refreshTokens.get(spent);
            await state.whileRefreshing?.();
            // Long enough for a second caller to arrive meanwhile.
            await new Promise((resolve) => setTimeout(resolve, 20));
            if (!grant || !refreshTokens.delete(spent)) {
                return Response.json({ error: "bad_refresh_token" });
            }
            accessTokens.delete(grant.access);
            issued += 1;
            const access = `ghu_new${issued}`;
            accessTokens.set(access, grant.id);
            refreshTokens.set(`ghr_new${issued}`, { access, id: grant.id });
            return Response.json({
                access_token: access,
                expires_in: 28_800,
                refresh_token: `ghr_new${issued}`,
                refresh_token_expires_in: 15_897_600,
                scope: "",
                token_type: "bearer",
            });
        }
        if (state.userLookupStatus !== 200) {
            return new Response("{}", { status: state.userLookupStatus });
        }
        const headers = init?.headers as Record<string, string>;
        const id = accessTokens.get(
            (headers.Authorization ?? "").replace("Bearer ", "")
        );
        return id === undefined
            ? new Response("{}", { status: 401 })
            : Response.json({ id, login: "octo" });
    }) as unknown as typeof fetch;

    return {
        fetchImpl,
        isAlive: (accessToken: string) => accessTokens.has(accessToken),
        /** The user revoked the App on GitHub. */
        revokeAll: () => {
            accessTokens.clear();
            refreshTokens.clear();
        },
        state,
    };
}

/** `github_user_tokens` in memory, with the same version matching. */
export function createMemoryTokenStore() {
    const rows = new Map<string, StoredToken>();
    const state = { failReplace: 0, identityGone: false };
    const matching = (userId: string, version: string) => {
        const row = rows.get(userId);
        return row?.version === version ? row : undefined;
    };

    const store: TokenStore = {
        async claimRefresh(userId, version, now, leaseUntil) {
            const row = matching(userId, version);
            if (!row || (row.refreshLeaseUntil ?? 0) >= now) return null;
            const claimed = crypto.randomUUID();
            rows.set(userId, {
                ...row,
                refreshLeaseUntil: leaseUntil,
                version: claimed,
            });
            return claimed;
        },
        async markVerified(userId, version) {
            const row = matching(userId, version);
            if (row) rows.set(userId, { ...row, ownerVerified: true });
            return Boolean(row);
        },
        async read(userId) {
            return rows.get(userId) ?? null;
        },
        async releaseRefresh(userId, version) {
            const row = matching(userId, version);
            if (row) rows.set(userId, { ...row, refreshLeaseUntil: null });
            return Boolean(row);
        },
        async remove(userId, version) {
            return matching(userId, version) ? rows.delete(userId) : false;
        },
        async replace(userId, version, token) {
            if (state.failReplace > 0) {
                state.failReplace -= 1;
                throw new Error("database is down");
            }
            const row = matching(userId, version);
            if (!row) return null;
            const next = { ...row, ...fresh(token) };
            rows.set(userId, next);
            return next.version;
        },
        async save({ identityId, userId }, token) {
            if (state.identityGone) return false;
            rows.set(userId, { ...fresh(token), identityId });
            return true;
        },
        async saveIfAbsent(owner, token) {
            return rows.has(owner.userId) || store.save(owner, token);
        },
    };
    return { rows, state, store };
}

function fresh(token: NewStoredToken) {
    return {
        ...token,
        refreshLeaseUntil: null,
        version: crypto.randomUUID(),
    };
}
