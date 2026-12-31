import { z } from "zod";

export type TokenCipher = {
    /** `null` when the text was sealed with another key, or for another owner. */
    open(sealed: string, owner: TokenOwner): Promise<GithubTokenPair | null>;
    seal(pair: GithubTokenPair, owner: TokenOwner): Promise<string>;
};

export type TokenOwner = { identityId: string; userId: string };

/** Both tokens of one GitHub App user authorization. */
type GithubTokenPair = { accessToken: string; refreshToken: string };

const FORMAT = "v1";
const KEY_BYTES = 32;
/** The nonce size AES-GCM is specified for. */
const NONCE_BYTES = 12;

const pairSchema = z.object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
});

/**
 * AES-256-GCM for stored token pairs (ADR 0044). `encodedKey` is 32 random
 * bytes in base64 (`openssl rand -base64 32`); `null` when it is anything
 * else, so a mistyped secret turns the feature off instead of weakening it.
 *
 * Every write takes a new random nonce. The owner is authenticated with the
 * ciphertext, so a row copied onto another user does not open.
 */
export function createTokenCipher(
    encodedKey: string | undefined
): null | TokenCipher {
    const keyBytes = fromBase64(encodedKey?.trim() ?? "");
    if (keyBytes?.byteLength !== KEY_BYTES) return null;
    const key = crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, [
        "decrypt",
        "encrypt",
    ]);

    return {
        async open(sealed, owner) {
            const [format, nonce, data, ...rest] = sealed.split(".");
            const iv = fromBase64(nonce ?? "");
            const ciphertext = fromBase64(data ?? "");
            if (format !== FORMAT || !iv || !ciphertext || rest.length > 0) {
                return null;
            }
            try {
                const plain = await crypto.subtle.decrypt(
                    { additionalData: ownerBytes(owner), iv, name: "AES-GCM" },
                    await key,
                    ciphertext
                );
                return pairSchema.parse(
                    JSON.parse(new TextDecoder().decode(plain))
                );
            } catch {
                return null;
            }
        },
        async seal(pair, owner) {
            const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
            const ciphertext = await crypto.subtle.encrypt(
                { additionalData: ownerBytes(owner), iv, name: "AES-GCM" },
                await key,
                new TextEncoder().encode(
                    JSON.stringify({
                        accessToken: pair.accessToken,
                        refreshToken: pair.refreshToken,
                    })
                )
            );
            return [
                FORMAT,
                toBase64(iv),
                toBase64(new Uint8Array(ciphertext)),
            ].join(".");
        },
    };
}

function fromBase64(text: string): null | Uint8Array<ArrayBuffer> {
    if (text.length === 0) return null;
    try {
        return Uint8Array.from(atob(text), (char) => char.codePointAt(0)!);
    } catch {
        return null;
    }
}

function ownerBytes({ identityId, userId }: TokenOwner) {
    return new TextEncoder().encode(
        `github-user-token:${FORMAT}:${userId}:${identityId}`
    );
}

function toBase64(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) binary += String.fromCodePoint(byte);
    return btoa(binary);
}
