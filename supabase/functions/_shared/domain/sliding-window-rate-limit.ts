export type SlidingWindowRateLimiter = {
    check(key: string, nowMs?: number): RateLimitResult;
};

type RateLimitAllowed = {
    allowed: true;
    remaining: number;
    resetAtMs: number;
};

type RateLimitBlocked = {
    allowed: false;
    resetAtMs: number;
    retryAfterSec: number;
};

type RateLimitResult = RateLimitAllowed | RateLimitBlocked;

/**
 * In-memory sliding window, shared by the Edge Functions and the MCP Worker as
 * the fallback of their real limiters: it counts per isolate, not across
 * instances.
 */
export function createSlidingWindowRateLimiter(options: {
    limit: number;
    windowMs: number;
}): SlidingWindowRateLimiter {
    const hits = new Map<string, number[]>();
    const { limit, windowMs } = options;

    return {
        check(key: string, nowMs = Date.now()): RateLimitResult {
            const windowStart = nowMs - windowMs;
            const timestamps = (hits.get(key) ?? []).filter(
                (timestamp) => timestamp > windowStart
            );

            if (timestamps.length >= limit) {
                const oldest = timestamps[0]!;
                const resetAtMs = oldest + windowMs;
                return {
                    allowed: false,
                    resetAtMs,
                    retryAfterSec: Math.max(
                        1,
                        Math.ceil((resetAtMs - nowMs) / 1000)
                    ),
                };
            }

            timestamps.push(nowMs);
            hits.set(key, timestamps);

            return {
                allowed: true,
                remaining: limit - timestamps.length,
                resetAtMs: nowMs + windowMs,
            };
        },
    };
}
