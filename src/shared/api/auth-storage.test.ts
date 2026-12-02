import { describe, expect, it } from "vitest";

import {
    createProviderTokenFreeStorage,
    stripProviderTokens,
} from "./auth-storage";

function memoryStorage() {
    const map = new Map<string, string>();
    return {
        getItem: (key: string) => map.get(key) ?? null,
        map,
        removeItem: (key: string) => {
            map.delete(key);
        },
        setItem: (key: string, value: string) => {
            map.set(key, value);
        },
    };
}

const SESSION = {
    access_token: "jwt",
    provider_refresh_token: "ghr_refresh",
    provider_token: "ghu_access",
    refresh_token: "supabase-refresh",
    user: { id: "user-1" },
};

describe("stripProviderTokens", () => {
    it("drops provider_token and provider_refresh_token from a session", () => {
        expect(
            JSON.parse(stripProviderTokens(JSON.stringify(SESSION)))
        ).toEqual({
            access_token: "jwt",
            refresh_token: "supabase-refresh",
            user: { id: "user-1" },
        });
    });

    it("passes values that are not a session through unchanged", () => {
        expect(stripProviderTokens("pkce-verifier")).toBe("pkce-verifier");
        expect(stripProviderTokens('{"broken"')).toBe('{"broken"');
        const plain = JSON.stringify({ access_token: "jwt" });
        expect(stripProviderTokens(plain)).toBe(plain);
    });
});

describe("createProviderTokenFreeStorage", () => {
    it("never writes provider tokens", () => {
        const backing = memoryStorage();
        const storage = createProviderTokenFreeStorage(backing);

        storage.setItem("sb-ref-auth-token", JSON.stringify(SESSION));

        const saved = backing.map.get("sb-ref-auth-token") ?? "";
        expect(saved).not.toContain("ghu_access");
        expect(saved).not.toContain("ghr_refresh");
        expect(JSON.parse(saved)).toMatchObject({ access_token: "jwt" });
    });

    it("scrubs a session an older build saved with provider tokens", () => {
        const backing = memoryStorage();
        backing.setItem("sb-ref-auth-token", JSON.stringify(SESSION));
        const storage = createProviderTokenFreeStorage(backing);

        const read = storage.getItem("sb-ref-auth-token") ?? "";

        expect(read).not.toContain("ghu_access");
        expect(backing.map.get("sb-ref-auth-token")).toBe(read);
    });

    it("removes and passes through other keys", () => {
        const backing = memoryStorage();
        const storage = createProviderTokenFreeStorage(backing);

        storage.setItem("sb-ref-auth-token-code-verifier", "verifier");
        expect(storage.getItem("sb-ref-auth-token-code-verifier")).toBe(
            "verifier"
        );
        storage.removeItem("sb-ref-auth-token-code-verifier");
        expect(storage.getItem("sb-ref-auth-token-code-verifier")).toBeNull();
    });
});
