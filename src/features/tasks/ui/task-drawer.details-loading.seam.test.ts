import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
    readFileSync(path.join(dirname, relative), "utf8");

const drawer = readTasksFile("ui/task-drawer.tsx");
const links = read("task-links-section.tsx");
const fields = read("../../custom-fields/ui/task-custom-fields-section.tsx");
const locales = {
    en: JSON.parse(read("../../../app/locales/board/en.json")) as LocaleTree,
    ru: JSON.parse(read("../../../app/locales/board/ru.json")) as LocaleTree,
};

type LocaleTree = { [key: string]: LocaleTree | string };

/** The JSX element that contains `marker`, from its opening `<Tag`. */
function elementAround(source: string, tag: string, marker: string): string {
    const at = source.indexOf(marker);
    expect(at, marker).toBeGreaterThan(-1);
    const start = source.lastIndexOf(`<${tag}`, at);
    expect(start, `<${tag} before ${marker}`).toBeGreaterThan(-1);
    return source.slice(start, at);
}

function localeValue(tree: LocaleTree, key: string): unknown {
    let node: LocaleTree | string | undefined = tree;
    for (const part of key.split(".")) {
        if (typeof node !== "object") return undefined;
        node = node[part];
    }
    return node;
}

/** The text from `head` to the first occurrence of `end` after `head`. */
function slice(source: string, head: string, end: string): string {
    const start = source.indexOf(head);
    expect(start, head).toBeGreaterThan(-1);
    const stop = source.indexOf(end, start + head.length);
    expect(stop, `end of ${head}`).toBeGreaterThan(start);
    return source.slice(start, stop);
}

describe("task drawer while the Task's details load (#426)", () => {
    it("derives one details state from the details query", () => {
        expect(drawer).toContain("resolveTaskDetailsState(taskDetailsQuery)");
        expect(drawer).toContain(
            'const detailsLoaded = detailsState === "ready"'
        );
    });

    it("copies the Task as text only once its details are loaded", () => {
        const copy = slice(
            readTasksFile("model/use-task-copy.ts"),
            "const handleCopyTaskText = async () => {",
            "\n    };"
        );
        expect(copy).toMatch(/if \(!task \|\| !detailsLoaded\) return;/);
        expect(
            elementAround(
                readTasksFile("ui/task-drawer-title.tsx"),
                "Button",
                "void handleCopyTaskText();"
            )
        ).toMatch(/disabled=\{\s*!detailsLoaded\s*\}/);
    });

    it("hands the details state and a retry to Description and Task Links", () => {
        expect(drawer).toMatch(/loadState:\s*detailsState/);
        const linksUse = slice(drawer, "<TaskLinksSection", "/>");
        expect(linksUse).toContain("detailsState={detailsState}");
        expect(linksUse).toContain("onRetryDetails={retryDetails}");
    });

    it("Task Links: skeleton while loading, error with retry, add only once loaded", () => {
        expect(links).toContain(
            'import { Skeleton } from "@/shared/shadcn/ui/skeleton";'
        );
        expect(links).toContain(
            'const canAdd = canEdit && detailsState === "ready";'
        );
        // Every add control waits for the loaded peers.
        expect(links).not.toMatch(/\{canEdit \? \(\s*open/);
        expect(links).not.toContain("canEdit && open");
        expect(links).toContain('t("taskLinks.loadFailed")');
        expect(links).toContain("onRetryDetails()");
    });

    it("Description: skeleton while loading, error with retry", () => {
        expect(fields).toContain('from "@/shared/shadcn/ui/skeleton";');
        expect(fields).toContain('description.loadState === "loading"');
        expect(fields).toContain('("fields.descriptionLoadFailed")');
        expect(fields).toContain("description.onRetry");
    });

    it("has EN and RU copy for the new states", () => {
        for (const key of [
            "fields.descriptionLoadFailed",
            "fields.descriptionRetry",
            "taskLinks.loadFailed",
            "taskLinks.retry",
        ]) {
            expect(typeof localeValue(locales.en, key), `en ${key}`).toBe(
                "string"
            );
            expect(typeof localeValue(locales.ru, key), `ru ${key}`).toBe(
                "string"
            );
        }
    });
});
