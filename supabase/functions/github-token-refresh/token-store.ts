import type { DatabaseClient } from "../_shared/database-client.ts";
import type { TokenOwner } from "./token-cipher.ts";

export type NewStoredToken = {
    accessExpiresAt: number;
    encryptedPair: string;
    ownerVerified: boolean;
};

/** One row of `github_user_tokens`; times are epoch ms. */
export type StoredToken = NewStoredToken & {
    identityId: string;
    refreshLeaseUntil: null | number;
    /** New for every pair and every claim; a write names the one it replaces. */
    version: string;
};

/**
 * Stored token pairs. Every conditional write (`claimRefresh`, `replace`,
 * `releaseRefresh`, `markVerified`, `remove`) is one UPDATE or DELETE that
 * matches on `version`, so of two concurrent writers exactly one wins, and no
 * lock or transaction outlives the statement. A database failure throws
 * `TokenStoreError`.
 */
export type TokenStore = {
    /** The claimed version, or `null` when somebody else holds the row. */
    claimRefresh(
        userId: string,
        version: string,
        now: number,
        leaseUntil: number
    ): Promise<null | string>;
    markVerified(userId: string, version: string): Promise<boolean>;
    read(userId: string): Promise<null | StoredToken>;
    releaseRefresh(userId: string, version: string): Promise<boolean>;
    remove(userId: string, version: string): Promise<boolean>;
    /** The new version, or `null` when `version` was superseded or removed. */
    replace(
        userId: string,
        version: string,
        token: NewStoredToken
    ): Promise<null | string>;
    /** Replaces any pair there is. False when the identity was unlinked meanwhile. */
    save(owner: TokenOwner, token: NewStoredToken): Promise<boolean>;
    /** `save`, except that a pair already there stays. */
    saveIfAbsent(owner: TokenOwner, token: NewStoredToken): Promise<boolean>;
};

const FOREIGN_KEY_VIOLATION = "23503";

/** Carries the Postgres code only: a message may quote the row. */
class TokenStoreError extends Error {
    constructor(code: string | undefined) {
        super(`token_store_failed:${code ?? "unknown"}`);
        this.name = "TokenStoreError";
    }
}

/** `client` must hold the service role; no other role reaches the table. */
export function createTokenStore(client: DatabaseClient): TokenStore {
    const table = () => client.from("github_user_tokens");
    const insert = async (
        { identityId, userId }: TokenOwner,
        token: NewStoredToken,
        ignoreDuplicates: boolean
    ) => {
        const { error } = await table().upsert(
            { ...toRow(token), identity_id: identityId, user_id: userId },
            { ignoreDuplicates, onConflict: "user_id" }
        );
        if (error?.code === FOREIGN_KEY_VIOLATION) return false;
        if (error) throw new TokenStoreError(error.code);
        return true;
    };

    return {
        async claimRefresh(userId, version, now, leaseUntil) {
            const claimed = crypto.randomUUID();
            const { data, error } = await table()
                .update({
                    refresh_lease_until: toTimestamp(leaseUntil),
                    version: claimed,
                })
                .eq("user_id", userId)
                .eq("version", version)
                .or(
                    `refresh_lease_until.is.null,refresh_lease_until.lt.${toTimestamp(now)}`
                )
                .select("version");
            if (error) throw new TokenStoreError(error.code);
            return data.length > 0 ? claimed : null;
        },
        async markVerified(userId, version) {
            const { data, error } = await table()
                .update({ owner_verified: true })
                .eq("user_id", userId)
                .eq("version", version)
                .select("version");
            if (error) throw new TokenStoreError(error.code);
            return data.length > 0;
        },
        async read(userId) {
            const { data, error } = await table()
                .select(
                    "access_expires_at, encrypted_pair, identity_id, owner_verified, refresh_lease_until, version"
                )
                .eq("user_id", userId)
                .maybeSingle();
            if (error) throw new TokenStoreError(error.code);
            if (!data) return null;
            return {
                accessExpiresAt: Date.parse(data.access_expires_at),
                encryptedPair: data.encrypted_pair,
                identityId: data.identity_id,
                ownerVerified: data.owner_verified,
                refreshLeaseUntil:
                    data.refresh_lease_until === null
                        ? null
                        : Date.parse(data.refresh_lease_until),
                version: data.version,
            };
        },
        async releaseRefresh(userId, version) {
            const { data, error } = await table()
                .update({ refresh_lease_until: null })
                .eq("user_id", userId)
                .eq("version", version)
                .select("version");
            if (error) throw new TokenStoreError(error.code);
            return data.length > 0;
        },
        async remove(userId, version) {
            const { data, error } = await table()
                .delete()
                .eq("user_id", userId)
                .eq("version", version)
                .select("version");
            if (error) throw new TokenStoreError(error.code);
            return data.length > 0;
        },
        async replace(userId, version, token) {
            const next = toRow(token);
            const { data, error } = await table()
                .update(next)
                .eq("user_id", userId)
                .eq("version", version)
                .select("version");
            if (error) throw new TokenStoreError(error.code);
            return data.length > 0 ? next.version : null;
        },
        save: (owner, token) => insert(owner, token, false),
        saveIfAbsent: (owner, token) => insert(owner, token, true),
    };
}

function toRow(token: NewStoredToken) {
    return {
        access_expires_at: toTimestamp(token.accessExpiresAt),
        encrypted_pair: token.encryptedPair,
        owner_verified: token.ownerVerified,
        refresh_lease_until: null,
        updated_at: toTimestamp(Date.now()),
        version: crypto.randomUUID(),
    };
}

function toTimestamp(epochMs: number): string {
    return new Date(epochMs).toISOString();
}
