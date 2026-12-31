/**
 * PR gate: a PR into `dev` with a `feat` or `fix` commit or title adds a What's
 * new note, or carries the `no-whats-new` label when users will not notice the
 * change.
 *
 *   gh pr view <n> --json author,baseRefName,headRefName,isCrossRepository,labels,title > pr.json
 *   node scripts/whats-new-check.ts pr.json <base-ref> <head-ref>
 *
 * The PR comes as a JSON file and never through the shell: its title and branch
 * names are written by whoever opens it. A file, not a pipe: a synchronous read
 * of a pipe fails with EAGAIN while `gh` is still waiting for the API. Commits and files come from
 * git, because the API lists only the first 100 files.
 *
 * Not checked: PRs into another branch (`dev` -> `main`, the release PR),
 * the `main` -> `dev` sync the release workflow opens, Dependabot's PRs.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const NOTES_DIR = "src/features/whats-new/upcoming";
const SKIP_LABEL = "no-whats-new";
/** `feat: …`, `fix(board): …`, `feat!: …`, in any case, as release-please reads it. */
const USER_FACING = /^(?:feat|fix)(?:\([^)]*\))?!?:/i;

type PullRequest = {
    author: { login: string };
    baseRefName: string;
    headRefName: string;
    isCrossRepository: boolean;
    labels: Array<{ name: string }>;
    title: string;
};

export function checkWhatsNew(
    pr: PullRequest,
    commitTitles: string[],
    addedFiles: string[]
): { message: string; ok: boolean } {
    const exempt = exemption(pr);
    if (exempt) return { message: `Not checked: ${exempt}.`, ok: true };

    const userFacing = [pr.title, ...commitTitles].filter((title) =>
        USER_FACING.test(title)
    );
    if (userFacing.length === 0) {
        return { message: "No feat or fix in this PR.", ok: true };
    }

    const notes = addedFiles.filter(
        (file) =>
            path.posix.dirname(file) === NOTES_DIR && file.endsWith(".json")
    );
    if (notes.length > 0) {
        return { message: `Note added: ${notes.join(", ")}`, ok: true };
    }
    if (pr.labels.some((label) => label.name === SKIP_LABEL)) {
        return { message: `Skipped by the ${SKIP_LABEL} label.`, ok: true };
    }

    return {
        message: [
            "This PR has feat or fix changes and no What's new note:",
            ...userFacing.map((title) => `  ${title}`),
            `Add a JSON file to ${NOTES_DIR}/ (format in its README.md).`,
            `If users will not notice the change, put the \`${SKIP_LABEL}\` label on the PR instead.`,
        ].join("\n"),
        ok: false,
    };
}

function exemption(pr: PullRequest): string | undefined {
    if (pr.baseRefName !== "dev") return "the PR does not go into dev";
    // A fork's branch may be named main too.
    if (pr.headRefName === "main" && !pr.isCrossRepository) {
        return "it brings main back into dev";
    }
    // `gh` prints a GitHub App as `app/<name>`; no person can have that login.
    if (pr.author.login === "app/dependabot") return "Dependabot opened it";
    return undefined;
}

function gitLines(...arguments_: string[]): string[] {
    return execFileSync("git", arguments_, { encoding: "utf8" })
        .split("\n")
        .filter(Boolean);
}

function main() {
    const [prFile, base, head] = process.argv.slice(2);
    if (!prFile || !base || !head) {
        throw new Error(
            "Pass the PR's JSON file, the base and the head ref, e.g. pr.json origin/dev HEAD."
        );
    }

    const { message, ok } = checkWhatsNew(
        JSON.parse(readFileSync(prFile, "utf8")) as PullRequest,
        gitLines("log", "--format=%s", `${base}..${head}`),
        gitLines(
            "diff",
            "--name-only",
            "--diff-filter=A",
            `${base}...${head}`,
            "--",
            NOTES_DIR
        )
    );
    if (ok) {
        console.log(message);
    } else {
        console.error(message);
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
