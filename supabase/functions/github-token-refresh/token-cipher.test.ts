import { describe, expect, it } from "vitest";

import { createTokenCipher } from "./token-cipher";

const KEY = btoa("k".repeat(32));
const OWNER = { identityId: "identity-1", userId: "user-1" };
const PAIR = { accessToken: "ghu_a", refreshToken: "ghr_a" };

describe("token cipher", () => {
    it("opens what it sealed for the same owner", async () => {
        const cipher = createTokenCipher(KEY)!;

        const sealed = await cipher.seal(PAIR, OWNER);

        await expect(cipher.open(sealed, OWNER)).resolves.toEqual(PAIR);
    });

    it("takes a new nonce for every write", async () => {
        const cipher = createTokenCipher(KEY)!;

        const sealed = await Promise.all(
            Array.from({ length: 50 }, () => cipher.seal(PAIR, OWNER))
        );
        const nonces = sealed.map((text) => text.split(".")[1]);

        expect(new Set(nonces).size).toBe(50);
    });

    it.each([
        ["another user", { ...OWNER, userId: "user-2" }],
        ["another GitHub identity", { ...OWNER, identityId: "identity-2" }],
    ])("does not open for %s", async (_, owner) => {
        const cipher = createTokenCipher(KEY)!;

        const sealed = await cipher.seal(PAIR, OWNER);

        await expect(cipher.open(sealed, owner)).resolves.toBeNull();
    });

    it("does not open a changed ciphertext", async () => {
        const cipher = createTokenCipher(KEY)!;
        const sealed = await cipher.seal(PAIR, OWNER);
        const [format, nonce, data] = sealed.split(".");
        const changed = (data!.startsWith("A") ? "B" : "A") + data!.slice(1);

        await expect(
            cipher.open([format, nonce, changed].join("."), OWNER)
        ).resolves.toBeNull();
    });

    it("does not open with another key", async () => {
        const sealed = await createTokenCipher(KEY)!.seal(PAIR, OWNER);

        await expect(
            createTokenCipher(btoa("o".repeat(32)))!.open(sealed, OWNER)
        ).resolves.toBeNull();
    });

    it.each([
        ["missing", undefined],
        ["empty", ""],
        ["16 bytes", btoa("k".repeat(16))],
        ["not base64", "%%%"],
    ])("is off when the key is %s", (_, key) => {
        expect(createTokenCipher(key)).toBeNull();
    });
});
