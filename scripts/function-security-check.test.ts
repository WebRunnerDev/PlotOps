// Every function a new migration creates states its security mode:
// `security definer` or `security invoker`, never the silent default.
//
// Why: a migration that re-creates a function from `pg_get_functiondef` loses
// an explicit `security invoker` of its source, because Postgres does not print
// the default. The body then no longer matches the migration it claims to copy
// (docs/review-patterns.md, "Re-created function loses an attribute"). Stating
// the mode on every function makes the copy keep it, or fail here.
//
// Migrations before FIRST_CHECKED are left as they shipped.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDirectory = path.join(root, "supabase/migrations");

const FIRST_CHECKED = "20261210120000";

const FUNCTION_START =
    /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(/gi;
const BODY_START = /\bas\s+\$/i;
const SECURITY_MODE = /\bsecurity\s+(?:definer|invoker)\b/i;

/** Names of the functions in `sql` whose header states no security mode. */
function functionsWithoutSecurityMode(sql: string): string[] {
    const missing: string[] = [];
    for (const match of sql.matchAll(FUNCTION_START)) {
        const rest = sql.slice((match.index ?? 0) + match[0].length);
        const bodyAt = rest.search(BODY_START);
        const header = bodyAt === -1 ? rest : rest.slice(0, bodyAt);
        if (!SECURITY_MODE.test(header)) missing.push(match[1]);
    }
    return missing;
}

describe("functionsWithoutSecurityMode", () => {
    it("accepts a stated mode in either case", () => {
        expect(
            functionsWithoutSecurityMode(
                "create or replace function public.a() returns void\nlanguage sql\nsecurity invoker\nas $$ select 1 $$;\n" +
                    "CREATE FUNCTION public.b()\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\nAS $function$ begin end $function$;"
            )
        ).toEqual([]);
    });

    it("names a function that relies on the default", () => {
        expect(
            functionsWithoutSecurityMode(
                "CREATE OR REPLACE FUNCTION public.copied(p uuid)\n RETURNS void\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\nbegin\n  -- security definer in a comment does not count\nend $function$;"
            )
        ).toEqual(["public.copied"]);
    });
});

describe("migrations from " + FIRST_CHECKED, () => {
    const files = readdirSync(migrationsDirectory)
        .filter((file) => file.endsWith(".sql") && file >= FIRST_CHECKED)
        .toSorted();

    it.each(files)("%s states the security mode of every function", (file) => {
        const sql = readFileSync(path.join(migrationsDirectory, file), "utf8");
        expect(
            functionsWithoutSecurityMode(sql),
            "Add `security invoker` (or `security definer`) before `as $`: copy it from the function's last migration, since pg_get_functiondef omits SECURITY INVOKER"
        ).toEqual([]);
    });
});
