type StorageLike = Pick<Storage, "getItem" | "removeItem" | "setItem">;

/** Session fields that carry the OAuth provider's own tokens (GitHub, Google). */
const PROVIDER_TOKEN_FIELDS = ["provider_token", "provider_refresh_token"];

/**
 * Supabase Auth storage that never persists the OAuth provider's tokens
 * (TASK-180). supabase-js saves the whole session, so right after an OAuth
 * sign-in `provider_token` and `provider_refresh_token` would sit in
 * localStorage until the next JWT refresh replaced the session. The GitHub
 * token has its own session-scoped store (`github-token.ts`), which takes it
 * from the in-memory `SIGNED_IN` session before anything is read back.
 *
 * Values that are not a session (the PKCE code verifier) pass through as-is.
 * A session saved by an older build loses those fields when it is read.
 */
export function createProviderTokenFreeStorage(
    storage: StorageLike
): StorageLike {
    return {
        getItem(key) {
            const raw = storage.getItem(key);
            if (raw === null) return null;
            const stripped = stripProviderTokens(raw);
            if (stripped !== raw) storage.setItem(key, stripped);
            return stripped;
        },
        removeItem(key) {
            storage.removeItem(key);
        },
        setItem(key, value) {
            storage.setItem(key, stripProviderTokens(value));
        },
    };
}

/**
 * Browser localStorage, or an in-memory map where it is missing or blocked
 * (prerender, privacy modes) — the same fallback supabase-js uses itself.
 */
export function localStorageOrMemory(): StorageLike {
    try {
        const storage = globalThis.localStorage;
        const probe = "__plotops_storage_probe__";
        storage.setItem(probe, probe);
        storage.removeItem(probe);
        return storage;
    } catch {
        const memory = new Map<string, string>();
        return {
            getItem: (key) => memory.get(key) ?? null,
            removeItem: (key) => {
                memory.delete(key);
            },
            setItem: (key, value) => {
                memory.set(key, value);
            },
        };
    }
}

export function stripProviderTokens(value: string): string {
    if (!value.startsWith("{")) return value;
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        return value;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return value;
    }
    const record = parsed as Record<string, unknown>;
    if (!PROVIDER_TOKEN_FIELDS.some((field) => field in record)) return value;
    for (const field of PROVIDER_TOKEN_FIELDS) {
        delete record[field];
    }
    return JSON.stringify(record);
}
