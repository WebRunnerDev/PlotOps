import { defineConfig } from "vitest/config";

/**
 * Tests against a running local Supabase (`*.integration.test.ts`), kept out
 * of `npm test`: see `supabase/functions/github-webhook/local-supabase.test-helper.ts`
 * for the env they need. One file at a time: they share one database.
 */
export default defineConfig({
    test: {
        environment: "node",
        fileParallelism: false,
        hookTimeout: 120_000,
        include: ["supabase/functions/**/*.integration.test.ts"],
        testTimeout: 60_000,
    },
});
