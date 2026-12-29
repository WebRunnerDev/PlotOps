/** Rate limiting for the MCP Worker: Cloudflare binding + in-memory fallback. */

import type { SlidingWindowRateLimiter } from "@domain/sliding-window-rate-limit.ts";

/**
 * Cloudflare Workers Rate Limiting binding (`[[ratelimits]]` in wrangler.toml).
 * Counters are shared per Cloudflare location, not per isolate, and cost no
 * database round-trip.
 */
export type RateLimitBinding = {
    limit(options: { key: string }): Promise<{ success: boolean }>;
};

/**
 * Prefer the binding; fall back to the per-isolate window when the binding is
 * absent (unit tests) or errors, so a limiter outage never fails open or
 * blocks every request.
 */
export async function checkRateLimit(
    binding: RateLimitBinding | undefined,
    fallback: SlidingWindowRateLimiter,
    key: string
): Promise<boolean> {
    if (binding) {
        try {
            const { success } = await binding.limit({ key });
            return success;
        } catch {
            // fall through to the in-memory window
        }
    }
    return fallback.check(key).allowed;
}
