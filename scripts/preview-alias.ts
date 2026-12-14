/**
 * PR previews: turns a git branch into the alias of a Cloudflare Worker
 * preview (`wrangler versions upload --preview-alias <alias>`). The preview
 * then lives at `https://<alias>-<worker>.<subdomain>.workers.dev`, one stable
 * URL per branch that every push to the PR moves to the newest build.
 *
 *   node scripts/preview-alias.ts <branch> <worker-name>
 *
 * Cloudflare's rules (developers.cloudflare.com/workers/configuration/previews/):
 * lowercase letters, digits and dashes only, starting with a letter, and
 * alias + "-" + Worker name at most 63 characters (one DNS label). Every
 * alias ends in a short hash of the exact branch name: the cleanup maps
 * different branches to the same text (`fix/a_b` and `fix/a-b`, `Feat/X` and
 * `feat-x`), and a branch too long for the label is cut, so the text alone
 * could give two branches one URL. The hash keeps them apart.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const DNS_LABEL_LENGTH = 63;
const HASH_LENGTH = 6;

export function previewAlias(branch: string, workerName: string): string {
    const sanitized = branch
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, "-")
        .replaceAll(/^-|-$/g, "");
    if (!sanitized) {
        throw new Error(
            `Branch "${branch}" has no letter or digit to build a preview alias from.`
        );
    }
    const alias = /^[a-z]/.test(sanitized) ? sanitized : `b-${sanitized}`;
    const room = DNS_LABEL_LENGTH - workerName.length - 1;
    const hash = createHash("sha256")
        .update(branch)
        .digest("hex")
        .slice(0, HASH_LENGTH);
    const suffix = `-${hash}`;
    return alias.slice(0, room - suffix.length).replace(/-$/, "") + suffix;
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    const [branch, workerName] = process.argv.slice(2);
    if (!branch || !workerName) {
        console.error(
            "Usage: node scripts/preview-alias.ts <branch> <worker-name>"
        );
        process.exitCode = 1;
    } else {
        try {
            console.log(previewAlias(branch, workerName));
        } catch (error) {
            console.error(error instanceof Error ? error.message : error);
            process.exitCode = 1;
        }
    }
}
