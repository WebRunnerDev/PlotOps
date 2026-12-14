import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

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
