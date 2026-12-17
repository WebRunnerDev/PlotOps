import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tasksDirectory = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
);

/** The GitHub panel and the files its parts live in. */
const PANEL_FILES = [
    "model/use-git-attach.ts",
    "model/use-git-link-actions.ts",
    "model/use-refresh-git-links.ts",
    "ui/approve-pr-dialog.tsx",
    "ui/branch-pattern-dialog.tsx",
    "ui/close-pr-dialog.tsx",
    "ui/git-attach-form.tsx",
    "ui/git-attach-menu.tsx",
    "ui/git-link-menu.tsx",
    "ui/git-link-row.tsx",
    "ui/github-panel-no-repository.tsx",
    "ui/merge-pr-dialog.tsx",
    "ui/task-github-panel.tsx",
];

/** Their source as one text: a rule may sit in any of them. */
export function readGithubPanel() {
    return PANEL_FILES.map((name) =>
        readFileSync(path.join(tasksDirectory, name), "utf8").replaceAll(
            "\r\n",
            "\n"
        )
    ).join("\n");
}
