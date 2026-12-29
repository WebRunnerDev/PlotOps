import { createSlidingWindowRateLimiter } from "@domain/sliding-window-rate-limit.ts";
import { describe, expect, it } from "vitest";

import { checkRateLimit } from "./rate-limit.ts";

describe("checkRateLimit", () => {
    it("uses the binding verdict when present", async () => {
        const fallback = createSlidingWindowRateLimiter({
            limit: 100,
            windowMs: 60_000,
        });
        const keys: string[] = [];
        const binding = {
            limit: async ({ key }: { key: string }) => {
                keys.push(key);
                return { success: false };
            },
        };
        await expect(checkRateLimit(binding, fallback, "user:1")).resolves.toBe(
            false
        );
        expect(keys).toEqual(["user:1"]);
    });

    it("falls back to the in-memory window without a binding", async () => {
        const fallback = createSlidingWindowRateLimiter({
            limit: 1,
            windowMs: 60_000,
        });
        await expect(checkRateLimit(undefined, fallback, "ip:a")).resolves.toBe(
            true
        );
        await expect(checkRateLimit(undefined, fallback, "ip:a")).resolves.toBe(
            false
        );
    });

    it("falls back when the binding throws", async () => {
        const fallback = createSlidingWindowRateLimiter({
            limit: 5,
            windowMs: 60_000,
        });
        const binding = {
            limit: async () => {
                throw new Error("binding unavailable");
            },
        };
        await expect(checkRateLimit(binding, fallback, "ip:b")).resolves.toBe(
            true
        );
    });
});
