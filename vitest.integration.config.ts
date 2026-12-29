import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Tests against a running local Supabase (`*.integration.test.ts`), kept out
 * of `npm test`: see `supabase/functions/github-webhook/local-supabase.test-helper.ts`
 * for the env they need. One file at a time: they share one database.
 */
export default defineConfig({
    resolve: {
        alias: {
            "@": path.resolve(import.meta.dirname, "./src"),
            "@domain": path.resolve(
                import.meta.dirname,
                "./supabase/functions/_shared/domain"
            ),
        },
    },
    test: {
        // The app's client (`src/shared/api/supabase.ts`) goes to the same
        // stack, never to the project `.env` names; without the env it throws.
        env: {
            VITE_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_ANON_KEY ?? "",
            VITE_SUPABASE_URL: process.env.SUPABASE_URL ?? "",
        },
        environment: "node",
        fileParallelism: false,
        hookTimeout: 120_000,
        include: [
            "src/**/*.integration.test.ts",
            "supabase/functions/**/*.integration.test.ts",
        ],
        testTimeout: 60_000,
    },
});
