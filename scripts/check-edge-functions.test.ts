import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
    type DenoConfig,
    listFunctions,
    type PackageLock,
    pinnedImports,
} from "./check-edge-functions.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const functionsDirectory = path.join(root, "supabase/functions");

function readJson(file: string): unknown {
    return JSON.parse(readFileSync(path.join(root, file), "utf8"));
}

describe("Edge Functions", () => {
    const names = listFunctions(functionsDirectory);

    it("finds the deployed functions and skips _shared", () => {
        expect(names).toContain("github-webhook");
        expect(names).not.toContain("_shared");
    });

    // Tests run the functions on Node with package-lock versions; Supabase
    // runs them with the deno.json versions. Pinning the same versions keeps
    // what is tested and what is deployed one and the same.
    it.each(names)("%s pins the npm versions the tests run against", (name) => {
        const { imports } = readJson(
            `supabase/functions/${name}/deno.json`
        ) as DenoConfig;
        const lock = readJson("package-lock.json") as PackageLock;
        expect(imports, "run `npm run edge:sync`").toEqual(
            pinnedImports(imports, lock)
        );
    });

    // Deploys bundle only `supabase/functions`, so the generated schema types
    // live there too, as an exact copy (`npm run db:types` writes both).
    it("uses the same Database types as the app", () => {
        const app = readFileSync(
            path.join(root, "src/shared/api/database.types.ts"),
            "utf8"
        );
        const functions = readFileSync(
            path.join(functionsDirectory, "_shared/database.types.ts"),
            "utf8"
        );
        expect(functions === app, "run `npm run db:types`").toBe(true);
    });
});

describe("pinnedImports", () => {
    const lock = {
        packages: {
            "node_modules/@supabase/supabase-js": { version: "2.120.0" },
            "node_modules/unused": { version: "1.0.0" },
            "node_modules/unused/node_modules/zod": { version: "3.0.0" },
            "node_modules/zod": { version: "4.6.7" },
        },
    };

    it("moves an outdated pin to the package-lock version", () => {
        expect(
            pinnedImports(
                {
                    "@supabase/supabase-js":
                        "npm:@supabase/supabase-js@2.119.2",
                    zod: "npm:zod@4.6.7",
                },
                lock
            )
        ).toEqual({
            "@supabase/supabase-js": "npm:@supabase/supabase-js@2.120.0",
            zod: "npm:zod@4.6.7",
        });
    });

    it("refuses a package that package-lock does not hold", () => {
        expect(() => pinnedImports({ hono: "npm:hono@4.0.0" }, lock)).toThrow(
            "hono is not in package-lock.json"
        );
    });
});
