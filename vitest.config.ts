import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

// Tests run in UTC on every machine and in CI: a test that buckets by
// calendar day must not pass or fail with the runner's zone. A test about
// zones sets `process.env.TZ` itself and restores it: Node applies it at once
// only in a worker that is its own process, hence `pool: "forks"` below.
process.env.TZ = "UTC";

/**
 * React hooks rendered with Testing Library's `renderHook`: they need a DOM.
 * Every other test stays on plain Node, which starts faster.
 */
const HOOK_TESTS = "src/**/*.hook.test.ts";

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
        // `npm run test:coverage`, and the `coverage` job in CI. No threshold
        // yet. A file no test imports counts as 0%, not as missing.
        coverage: {
            exclude: [
                "**/*.test.ts",
                "**/*.test-helper.ts",
                "src/app/locales/test-translator.ts",
                "**/*.d.ts",
                "src/app/routeTree.gen.ts",
                "**/database.types.ts",
                // Upstream code, not written here.
                "src/shared/shadcn/ui/**",
                "src/shared/vendor/**",
            ],
            include: [
                "src/**/*.{ts,tsx}",
                "supabase/functions/**/*.ts",
                "workers/*/src/**/*.ts",
            ],
            provider: "v8",
            reporter: ["text-summary", "html"],
        },
        // See `process.env.TZ` above: a worker thread keeps its first zone.
        pool: "forks",
        projects: [
            {
                extends: true,
                test: {
                    environment: "node",
                    exclude: [
                        ...configDefaults.exclude,
                        // Need a running local Supabase:
                        // `npm run test:integration`.
                        "**/*.integration.test.ts",
                        HOOK_TESTS,
                    ],
                    include: [
                        "src/**/*.test.ts",
                        "supabase/functions/**/*.test.ts",
                        "config/**/*.test.ts",
                        "scripts/**/*.test.ts",
                        "workers/mcp/src/**/*.test.ts",
                        "workers/web/src/**/*.test.ts",
                    ],
                    name: "node",
                },
            },
            {
                extends: true,
                test: {
                    // Never a real project: `.env.local` may name one.
                    env: {
                        VITE_SUPABASE_PUBLISHABLE_KEY: "test",
                        VITE_SUPABASE_URL: "http://supabase.invalid",
                    },
                    environment: "happy-dom",
                    include: [HOOK_TESTS],
                    name: "hooks",
                },
            },
        ],
    },
});
