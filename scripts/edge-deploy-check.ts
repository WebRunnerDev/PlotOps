/**
 * Release step, after `supabase functions deploy`: checks that production
 * serves every Edge Function in `supabase/functions/` the way `config.toml`
 * says. Reads the JSON of `supabase functions list` from stdin.
 *
 *   supabase functions list --project-ref <ref> -o json \
 *     | node scripts/edge-deploy-check.ts --project-ref <ref>
 *
 * Fails when a function is missing, not ACTIVE, has another `verify_jwt`
 * (a webhook behind JWT stops receiving events), or does not boot: each one
 * gets a CORS preflight from a foreign Origin, which our `_shared/cors.ts`
 * answers with 403. A function that crashes on import answers 5xx instead.
 * The probe sends no token and no body.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { listFunctions } from "./check-edge-functions.ts";

const FUNCTIONS_DIR = "supabase/functions";
const CONFIG_FILE = "supabase/config.toml";
const PROBE_ORIGIN = "https://deploy-smoke.invalid";

export type DeployedFunction = {
    slug: string;
    status: string;
    verifyJwt: boolean;
};

export type LocalFunction = { name: string; verifyJwt: boolean };

export type Report = { lines: string[]; ok: boolean };

export function checkDeployedFunctions(
    local: LocalFunction[],
    deployed: DeployedFunction[]
): Report {
    const bySlug = new Map(deployed.map((entry) => [entry.slug, entry]));
    const lines: string[] = [];
    let ok = true;

    for (const { name, verifyJwt } of local) {
        const remote = bySlug.get(name);
        if (remote === undefined) {
            ok = false;
            lines.push(`FAIL  ${name}: not deployed`);
        } else if (remote.status !== "ACTIVE") {
            ok = false;
            lines.push(`FAIL  ${name}: status ${remote.status}`);
        } else if (remote.verifyJwt === verifyJwt) {
            lines.push(`ok    ${name}`);
        } else {
            ok = false;
            lines.push(
                `FAIL  ${name}: verify_jwt is ${remote.verifyJwt} in prod, ${verifyJwt} in config.toml`
            );
        }
    }

    const localNames = new Set(local.map((entry) => entry.name));
    for (const { slug } of deployed) {
        if (!localNames.has(slug)) {
            lines.push(`note  ${slug}: in prod only, not in the repo`);
        }
    }

    return { lines, ok };
}

/** Entries of `supabase functions list -o json`. */
export function parseDeployedFunctions(raw: string): DeployedFunction[] {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
        throw new TypeError(
            "Expected a JSON array from `supabase functions list -o json`."
        );
    }
    return parsed.flatMap((entry: unknown) => {
        if (!entry || typeof entry !== "object") return [];
        const { slug, status, verify_jwt } = entry as Record<string, unknown>;
        if (typeof slug !== "string") return [];
        return [
            {
                slug,
                status: typeof status === "string" ? status : "UNKNOWN",
                verifyJwt: verify_jwt !== false,
            },
        ];
    });
}

/** CORS preflight from a foreign Origin: 403 means the function booted. */
export async function probeFunctions(
    names: string[],
    projectReference: string,
    fetchFunction: typeof fetch = fetch
): Promise<Report> {
    const lines: string[] = [];
    let ok = true;
    for (const name of names) {
        const url = `https://${projectReference}.supabase.co/functions/v1/${name}`;
        let status: number | string;
        try {
            const response = await fetchFunction(url, {
                headers: { Origin: PROBE_ORIGIN },
                method: "OPTIONS",
                signal: AbortSignal.timeout(15_000),
            });
            status = response.status;
        } catch (error) {
            status = error instanceof Error ? error.message : String(error);
        }
        if (status === 403) {
            lines.push(`ok    ${name} answers`);
        } else {
            ok = false;
            lines.push(
                `FAIL  ${name}: preflight got ${status}, expected 403 from _shared/cors.ts`
            );
        }
    }
    return { lines, ok };
}

/** `verify_jwt` of `[functions.<name>]`; Supabase defaults it to true. */
export function readVerifyJwt(configToml: string, name: string): boolean {
    const lines = configToml.split("\n");
    const start = lines.findIndex(
        (line) => line.trim() === `[functions.${name}]`
    );
    if (start === -1) return true;
    for (const line of lines.slice(start + 1)) {
        const trimmed = line.trim();
        if (trimmed.startsWith("[")) break;
        const match = /^verify_jwt\s*=\s*(true|false)\b/.exec(trimmed);
        if (match) return match[1] === "true";
    }
    return true;
}

async function main() {
    const projectReference = projectReferenceArgument(process.argv.slice(2));
    let raw = "";
    for await (const chunk of process.stdin) raw += String(chunk);

    const config = readFileSync(CONFIG_FILE, "utf8");
    const local = listFunctions(FUNCTIONS_DIR).map((name) => ({
        name,
        verifyJwt: readVerifyJwt(config, name),
    }));

    const listed = checkDeployedFunctions(local, parseDeployedFunctions(raw));
    const probed = await probeFunctions(
        local.map((entry) => entry.name),
        projectReference
    );
    for (const line of [...listed.lines, ...probed.lines]) console.log(line);

    if (!listed.ok || !probed.ok) {
        console.error(
            "\nProduction Edge Functions do not match the repo (docs/SUPABASE.md#edge-functions)."
        );
        process.exitCode = 1;
    }
}

function projectReferenceArgument(argv: string[]): string {
    const index = argv.indexOf("--project-ref");
    const value = index === -1 ? undefined : argv[index + 1];
    if (!value) throw new Error("Pass --project-ref <ref>.");
    return value;
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        await main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
