import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createLocalClient } from "../github-webhook/local-supabase.test-helper";
import { createFakeGithub } from "./fakes.test-helper";
import { currentAccessToken } from "./stored-access-token";
import { createTokenCipher } from "./token-cipher";
import { createTokenStore } from "./token-store";

const HOUR_MS = 60 * 60 * 1000;

/**
 * The concurrency promises of ADR 0044 hold in Postgres, not in the handler:
 * these cases run the real store through PostgREST against a local Supabase.
 * A GitHub identity cannot be made through the Auth admin API, so the pair
 * hangs on the user's email identity: the foreign key takes any identity.
 */
describe("stored GitHub token against local Supabase", () => {
    const supabase = createLocalClient();
    const store = createTokenStore(supabase);
    const cipher = createTokenCipher(btoa("k".repeat(32)))!;
    let owner: { identityId: string; userId: string };

    const save = async (accessToken: string, refreshToken: string) => {
        await store.save(owner, {
            accessExpiresAt: Date.now() - HOUR_MS,
            encryptedPair: await cipher.seal(
                { accessToken, refreshToken },
                owner
            ),
            ownerVerified: true,
        });
    };

    beforeAll(async () => {
        const { data, error } = await supabase.auth.admin.createUser({
            email: `it-${crypto.randomUUID().slice(0, 8)}@example.test`,
            email_confirm: true,
        });
        if (error) throw error;
        owner = {
            identityId: data.user.identities![0]!.identity_id,
            userId: data.user.id,
        };
    });

    beforeEach(async () => {
        await save("ghu_octo", "ghr_octo");
    });

    afterAll(async () => {
        await supabase.auth.admin.deleteUser(owner.userId);
    });

    it("lets one of ten devices refresh and gives all of them its token", async () => {
        const github = createFakeGithub({ octo: 4242 });
        const device = () =>
            currentAccessToken(
                {
                    app: { clientId: "id", clientSecret: "app-secret" },
                    cipher,
                    fetchImpl: github.fetchImpl,
                    now: Date.now,
                    sleep: (ms) =>
                        new Promise((resolve) => setTimeout(resolve, ms)),
                    store,
                },
                { ...owner, githubId: "4242" }
            );

        const outcomes = await Promise.all(Array.from({ length: 10 }, device));

        expect(github.state.refreshCalls).toBe(1);
        expect(outcomes.map((outcome) => outcome.status)).toEqual(
            Array.from({ length: 10 }, () => "ok")
        );
        expect(
            new Set(
                outcomes.map((outcome) =>
                    outcome.status === "ok" ? outcome.accessToken : null
                )
            )
        ).toEqual(new Set(["ghu_new1"]));
    });

    it("refuses a second claim until the first one expires", async () => {
        const now = Date.now();
        const { version } = (await store.read(owner.userId))!;
        const first = await store.claimRefresh(
            owner.userId,
            version,
            now,
            now + 30_000
        );

        const during = await store.claimRefresh(
            owner.userId,
            first!,
            now + 29_000,
            now + 60_000
        );
        const after = await store.claimRefresh(
            owner.userId,
            first!,
            now + 31_000,
            now + 60_000
        );

        expect(first).not.toBeNull();
        expect(during).toBeNull();
        expect(after).not.toBeNull();
    });

    it("changes nothing for a version that a new sign-in replaced", async () => {
        const { version } = (await store.read(owner.userId))!;
        await save("ghu_signin", "ghr_signin");
        const stale = {
            accessExpiresAt: Date.now(),
            encryptedPair: "v1.stale",
            ownerVerified: false,
        };

        await expect(
            store.replace(owner.userId, version, stale)
        ).resolves.toBeNull();
        await expect(store.remove(owner.userId, version)).resolves.toBe(false);
        const row = await store.read(owner.userId);
        await expect(cipher.open(row!.encryptedPair, owner)).resolves.toEqual({
            accessToken: "ghu_signin",
            refreshToken: "ghr_signin",
        });
    });

    it("refuses to save for an identity that is gone", async () => {
        await expect(
            store.save(
                { ...owner, identityId: crypto.randomUUID() },
                {
                    accessExpiresAt: Date.now(),
                    encryptedPair: "v1.x",
                    ownerVerified: true,
                }
            )
        ).resolves.toBe(false);
    });
});
