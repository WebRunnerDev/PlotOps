import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

// Tests run in UTC on every machine and in CI: a test that buckets by
// calendar day must not pass or fail with the runner's zone. A test about
// zones sets `process.env.TZ` itself and restores it (Node applies it at once).
process.env.TZ = "UTC";

export default defineConfig({
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./src"),
        },
    },
    test: {
        environment: "node",
        // Need a running local Supabase: `npm run test:integration`.
        exclude: [...configDefaults.exclude, "**/*.integration.test.ts"],
        include: [
            "src/**/*.test.ts",
            "supabase/functions/**/*.test.ts",
            "config/**/*.test.ts",
            "scripts/**/*.test.ts",
            "workers/mcp/src/**/*.test.ts",
            "workers/web/src/**/*.test.ts",
        ],
    },
});
