import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readTasksFile } from "@/features/tasks/ui/task-drawer.test-helper";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
    readFileSync(path.join(dirname, relative), "utf8");

const drawer = readTasksFile("ui/task-drawer.tsx");
const section = read("../../custom-fields/ui/task-custom-fields-section.tsx");
const check = read("../../custom-fields/model/use-task-type-change-check.ts");

/** The text from `head` to the first occurrence of `end` after `head`. */
function slice(source: string, head: string, end: string): string {
    const start = source.indexOf(head);
    expect(start, head).toBeGreaterThan(-1);
    const stop = source.indexOf(end, start + head.length);
    expect(stop, `end of ${head}`).toBeGreaterThan(start);
    return source.slice(start, stop);
}

describe("task drawer: the Task type change check (TASK-334)", () => {
    it("keeps the Type select disabled until the Task's details, its Custom fields and their values have loaded", () => {
        expect(drawer).toMatch(
            /const canChangeType =\s*canEdit && detailsLoaded && typeChangeCheck\.ready;/
        );
        expect(slice(drawer, "<TaskDrawerFields", "/>")).toMatch(
            /canChangeType=\{canChangeType\}/
        );
        expect(
            slice(
                readTasksFile("ui/task-drawer-fields.tsx"),
                "<TaskTypeField",
                "/>"
            )
        ).toMatch(/canEdit=\{canChangeType\}/);
        expect(check).toMatch(
            /resolveQueryLoadView\(\{\s*fields: fieldsLoad,\s*values: valuesLoad,?\s*\}\)\.kind === "ready"/
        );
    });

    it("checks the Description draft and the Custom field drafts the section reports", () => {
        const request = slice(
            readTasksFile("model/use-task-type-change.ts"),
            "const requestTypeChange = (to: TaskType) => {",
            "\n    };"
        );
        expect(drawer).toMatch(
            /const \{ commitDescription, description \} = draft;/
        );
        expect(slice(drawer, "useTaskTypeChange({", "}")).toContain(
            " description,"
        );
        expect(request).toMatch(
            /typeChangeCheck\.hiddenFields\(\{\s*description,/
        );
        expect(slice(drawer, "<TaskCustomFieldsSection", "/>")).toMatch(
            /onDraftChange=\{\s*typeChangeCheck\.onDraftChange\s*\}/
        );
        expect(check).toMatch(/draftByFieldId: drafts\.current/);
    });

    it("has each Custom field report its unsaved draft until it saves or unmounts", () => {
        const report = slice(
            section,
            "useEffect(() => {\n        if (!dirty) return;",
            "}, ["
        );
        expect(report).toMatch(/onDraftChange\(fieldId, draft\);/);
        expect(report).toMatch(
            /return \(\) => \{\s*onDraftChange\(fieldId\);\s*\};/
        );
    });
});
