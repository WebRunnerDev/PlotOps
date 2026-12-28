/**
 * PR gate: every migration the PR adds must sort after the newest migration
 * already in the base branch. `supabase db reset` applies files by name and
 * accepts any order, but `supabase db push` on `main` refuses a local file
 * older than the last one applied in prod ("Found local migration files to
 * be inserted before the last migration on remote"), and deploys stop until
 * someone renames files by hand.
 *
 *   node scripts/migration-order-check.ts <base-ref>
 *
 * Compares the migration file names of HEAD with those of `<base-ref>`. In
 * CI HEAD is the PR merge commit and `<base-ref>` its first parent (the base
 * tip). Locally, `node scripts/migration-order-check.ts origin/dev`. If the
 * check fails, rename the new file with a fresh timestamp
 * (`npm run db:new -- <name>` makes one) and move its SQL over.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const MIGRATIONS_DIR = "supabase/migrations";
const VERSION = /^(\d{14})_.+\.sql$/;

export type Report = { lines: string[]; ok: boolean };

export function checkMigrationOrder(
    baseFiles: string[],
    headFiles: string[]
): Report {
    const base = new Set(baseFiles);
    const added = headFiles.filter((file) => !base.has(file)).toSorted();
    // Same-length digit strings: string order is numeric order.
    const latest = baseFiles
        .map((file) => migrationVersion(file))
        .filter((version) => version !== undefined)
        .toSorted()
        .at(-1);

    const lines: string[] = [];
    let ok = true;
    for (const file of added) {
        const version = migrationVersion(file);
        if (version === undefined) {
            ok = false;
            lines.push(
                `FAIL  ${file}: name is not <14-digit timestamp>_<name>.sql`
            );
        } else if (latest !== undefined && version <= latest) {
            ok = false;
            lines.push(
                `FAIL  ${file}: ${version} is not after ${latest}, the newest migration in the base branch`
            );
        } else {
            lines.push(`ok    ${file}`);
        }
    }
    if (added.length === 0) lines.push("No new migrations.");
    return { lines, ok };
}

/** File names under `supabase/migrations/` at a git revision. */
export function listMigrations(revision: string): string[] {
    const output = execFileSync(
        "git",
        ["ls-tree", "--name-only", `${revision}:${MIGRATIONS_DIR}`],
        { encoding: "utf8" }
    );
    return output.split("\n").filter(Boolean);
}

/** The 14-digit version of `<timestamp>_<name>.sql`, or undefined. */
export function migrationVersion(file: string): string | undefined {
    return VERSION.exec(file)?.[1];
}

function main() {
    const baseReference = process.argv[2];
    if (!baseReference) throw new Error("Pass the base ref, e.g. origin/dev.");

    const report = checkMigrationOrder(
        listMigrations(baseReference),
        listMigrations("HEAD")
    );
    for (const line of report.lines) console.log(line);
    if (!report.ok) {
        console.error(
            "\n`supabase db push` would refuse these on main. Rename each with a timestamp newer than the base branch's latest migration."
        );
        process.exitCode = 1;
    }
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
