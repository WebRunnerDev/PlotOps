import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const card = readFileSync(path.join(dirname, "task-card.tsx"), "utf8");

describe("Task card selection on touch screens", () => {
    it("hides the type icon where the touch-visible checkbox takes its place", () => {
        expect(card).toMatch(
            /pointer-coarse:pointer-events-auto pointer-coarse:opacity-100/
        );
        expect(card).toMatch(
            /"group-hover\/task:opacity-0 group-focus-within\/task:opacity-0 pointer-coarse:opacity-0"/
        );
    });

    it("toggles selection on a tap in the checkbox's hit area", () => {
        expect(card).toMatch(
            /if \(\s*event\.target === event\.currentTarget\s*\) \{\s*selection\.onCheckedChange\(\);/
        );
    });

    it("keeps a quick select-and-clear from opening the card", () => {
        expect(card).toMatch(
            /data-no-card-open[\s\S]*?onDoubleClick=\{\(event\) => \{\s*event\.stopPropagation\(\);/
        );
    });
});
