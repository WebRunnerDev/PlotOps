/**
 * Removes orphaned Task images: `task-media` files whose Task no longer exists
 * (deleted directly or with its Board / Project / Team). Storage refuses SQL
 * deletes, so this lists them with `public.task_media_orphan_paths` and removes
 * them through the Storage API. Runs daily from .github/workflows/task-media-gc.yml.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/task-media-gc.ts [--dry-run]
 *
 * Prints counts only, never file names (they hold user and Task ids).
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const BATCH_SIZE = 500;
const MAX_BATCHES = 40;

export type GcOptions = {
    dryRun?: boolean;
    fetchImpl?: typeof fetch;
    serviceRoleKey: string;
    supabaseUrl: string;
};

export async function collectTaskMediaGarbage({
    dryRun = false,
    fetchImpl = fetch,
    serviceRoleKey,
    supabaseUrl,
}: GcOptions): Promise<{ found: number; removed: number }> {
    const base = supabaseUrl.replace(/\/+$/, "");
    const headers: Record<string, string> = {
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
    };
    // Legacy JWT keys go in Authorization too; new sb_secret_ keys must not.
    if (!serviceRoleKey.startsWith("sb_secret_")) {
        headers.Authorization = `Bearer ${serviceRoleKey}`;
    }

    let found = 0;
    let removed = 0;

    for (let batch = 0; batch < MAX_BATCHES; batch++) {
        const listResponse = await fetchImpl(
            `${base}/rest/v1/rpc/task_media_orphan_paths`,
            {
                body: JSON.stringify({ p_limit: BATCH_SIZE }),
                headers,
                method: "POST",
            }
        );
        if (!listResponse.ok) {
            throw new Error(
                `Listing orphans failed: HTTP ${listResponse.status}`
            );
        }
        const names = ((await listResponse.json()) as { name: string }[]).map(
            (row) => row.name
        );
        found += names.length;
        if (names.length === 0 || dryRun) break;

        const removeResponse = await fetchImpl(
            `${base}/storage/v1/object/task-media`,
            {
                body: JSON.stringify({ prefixes: names }),
                headers,
                method: "DELETE",
            }
        );
        if (!removeResponse.ok) {
            throw new Error(
                `Removing orphans failed: HTTP ${removeResponse.status}`
            );
        }
        const deleted = ((await removeResponse.json()) as unknown[]).length;
        removed += deleted;

        // Nothing went away: the next listing would return the same rows.
        if (deleted === 0) {
            throw new Error(
                `Storage removed none of ${names.length} orphaned files`
            );
        }
        if (names.length < BATCH_SIZE) break;
    }

    return { found, removed };
}

async function main() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
        throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    }
    const dryRun = process.argv.includes("--dry-run");
    const { found, removed } = await collectTaskMediaGarbage({
        dryRun,
        serviceRoleKey,
        supabaseUrl,
    });
    console.log(
        dryRun
            ? `task-media: ${found} orphaned file(s) in the first batch (dry run, nothing removed)`
            : `task-media: removed ${removed} of ${found} orphaned file(s)`
    );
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
