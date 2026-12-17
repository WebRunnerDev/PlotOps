import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("BacklogAddTask create seam", () => {
    it("creates into the section sprint (or backlog when sprintId is null)", () => {
        const source = readFileSync(
            path.join(dirname, "backlog-add-task.tsx"),
            "utf8"
        );

        expect(source).toMatch(/sprintId:\s*sprintId\s*\?\?\s*undefined/);
        expect(source).toMatch(/createTask\(\s*status\s*,\s*trimmed/);
        expect(source).toMatch(/canCreateTasks/);
    });
});

describe("BacklogPage wires create composers", () => {
    it("renders BacklogAddTask for planning sprints and the backlog section", () => {
        for (const [name, sprintId] of [
            ["backlog-sprint-section.tsx", "sprint.id"],
            ["backlog-pool-section.tsx", "null"],
        ] as const) {
            const source = readFileSync(path.join(dirname, name), "utf8");
            expect(source, name).toMatch(/<BacklogAddTask/);
            expect(source, name).toContain(`sprintId={${sprintId}}`);
            expect(source, name).toMatch(/status=\{firstColumnId\}/);
        }
    });
});
