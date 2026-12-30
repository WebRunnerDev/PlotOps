/**
 * CI step: type-checks every Supabase Edge Function with Deno, the runtime
 * that serves them. Vitest only transpiles these files, and no tsconfig
 * covers them, so without this a schema or library change that breaks a
 * function shows up only after deploy.
 *
 *   node scripts/check-edge-functions.ts
 *
 * Each function is checked with its own `deno.json` (the import map Supabase
 * deploys it with) against the shared `supabase/functions/deno.lock`, frozen:
 * a version that is not in the lockfile fails instead of being resolved anew.
 *
 * The npm versions in every `deno.json` equal the ones in `package-lock.json`
 * (`check-edge-functions.test.ts`). After a dependency update, rewrite those
 * pins and the lockfile, then check, with one command:
 *
 *   npm run edge:sync
 *
 * It runs this script with `--update-lock`, and Deno through npx, so Deno
 * need not be installed.
 *
 * Rule: check a Deno default against its docs before relying on it, and pass
 * the flag where a sync needs another value (`--minimum-dependency-age`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const FUNCTIONS_DIR = "supabase/functions";
const LOCK_FILE = path.join(FUNCTIONS_DIR, "deno.lock");

export interface DenoConfig {
    imports: Record<string, string>;
}

export interface PackageLock {
    packages: Record<string, { version?: string }>;
}

/** Function folders: every folder with an `index.ts`; `_shared` is not one. */
export function listFunctions(functionsDirectory: string): string[] {
    return readdirSync(functionsDirectory, { withFileTypes: true })
        .filter(
            (entry) =>
                entry.isDirectory() &&
                !entry.name.startsWith("_") &&
                existsSync(
                    path.join(functionsDirectory, entry.name, "index.ts")
                )
        )
        .map((entry) => entry.name)
        .toSorted();
}

/** The import map with every package pinned to its `package-lock.json` version. */
export function pinnedImports(
    imports: DenoConfig["imports"],
    lock: PackageLock
): DenoConfig["imports"] {
    return Object.fromEntries(
        Object.keys(imports).map((name) => {
            const version = lock.packages[`node_modules/${name}`]?.version;
            if (!version)
                throw new Error(`${name} is not in package-lock.json`);
            return [name, `npm:${name}@${version}`];
        })
    );
}

function main() {
    const updateLock = process.argv.includes("--update-lock");
    const names = listFunctions(FUNCTIONS_DIR);
    if (updateLock) syncPins(names);
    const failed: string[] = [];

    for (const name of names) {
        const directory = path.join(FUNCTIONS_DIR, name);
        const config = path.join(directory, "deno.json");
        if (!existsSync(config)) {
            console.error(`${name}: no deno.json (its deploy import map)`);
            failed.push(name);
            continue;
        }
        console.log(`deno check ${name}`);
        const result = spawnSync(
            "deno",
            [
                "check",
                "--quiet",
                `--config=${config}`,
                `--lock=${LOCK_FILE}`,
                // package-lock.json already chose the versions, so a sync takes
                // one published today too (Deno waits 24 hours by default).
                ...(updateLock ? ["--minimum-dependency-age=0"] : ["--frozen"]),
                path.join(directory, "index.ts"),
            ],
            { stdio: "inherit" }
        );
        if (result.error) {
            throw new Error(`Could not run deno: ${result.error.message}`, {
                cause: result.error,
            });
        }
        if (result.status !== 0) failed.push(name);
    }

    if (failed.length > 0) {
        console.error(`\nType check failed: ${failed.join(", ")}`);
        process.exitCode = 1;
        return;
    }
    console.log(`\n${names.length} Edge Functions type-check.`);
}

function readJson(file: string): unknown {
    return JSON.parse(readFileSync(file, "utf8"));
}

/** Rewrites the pins of every function before Deno reads any of them. */
function syncPins(names: string[]) {
    const lock = readJson("package-lock.json") as PackageLock;
    for (const name of names) {
        const file = path.join(FUNCTIONS_DIR, name, "deno.json");
        if (!existsSync(file)) continue;
        const config = readJson(file) as DenoConfig;
        const imports = pinnedImports(config.imports, lock);
        writeFileSync(
            file,
            `${JSON.stringify({ ...config, imports }, undefined, 4)}\n`
        );
    }
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    main();
}
