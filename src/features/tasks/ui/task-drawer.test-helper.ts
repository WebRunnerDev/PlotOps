import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tasksDirectory = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
);

/** The Task drawer and the files its parts live in. */
const DRAWER_FILES = [
    "lib/build-task-copy-metadata-sections.ts",
    "lib/resolve-task-drawer-access.ts",
    "model/use-task-archive-actions.ts",
    "model/use-task-board-move.ts",
    "model/use-task-copy.ts",
    "model/use-task-draft.ts",
    "model/use-task-drawer-task.ts",
    "model/use-task-swap.ts",
    "model/use-task-type-change.ts",
    "ui/task-delete-dialog.tsx",
    "ui/task-drawer-archive-actions.tsx",
    "ui/task-drawer-classes.ts",
    "ui/task-drawer-fields.tsx",
    "ui/task-drawer-github.tsx",
    "ui/task-drawer-header.tsx",
    "ui/task-drawer-people.tsx",
    "ui/task-drawer-title.tsx",
    "ui/task-drawer.tsx",
    "ui/task-move-board-dialog.tsx",
];

/** Their source as one text: a rule may sit in any of them. */
export function readTaskDrawer() {
    return DRAWER_FILES.map((name) => readTasksFile(name)).join("\n");
}

/** One file of the Tasks feature, by its path in it, with LF line ends. */
export function readTasksFile(name: string) {
    return readFileSync(path.join(tasksDirectory, name), "utf8").replaceAll(
        "\r\n",
        "\n"
    );
}
