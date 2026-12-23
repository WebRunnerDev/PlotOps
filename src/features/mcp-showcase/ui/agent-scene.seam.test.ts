import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../.."
);

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

const scene = read("src/features/mcp-showcase/ui/agent-scene.tsx");

describe("agent scene", () => {
    it("names its columns with the demo Board's column strings", () => {
        expect(scene).toMatch(/t\(`board:columns\.\$\{column\}`\)/);
        expect(scene).toMatch(/t\("board:columns\.inProgress"\)/);
    });

    it.each(["en", "ru"])(
        "has no column names of its own in the %s About copy",
        (lang) => {
            const about = JSON.parse(
                read(`src/app/locales/about/${lang}.json`)
            ) as { mcp: { scene: Record<string, string> } };

            expect(about.mcp.scene.ask?.length).toBeGreaterThan(0);
            expect(Object.keys(about.mcp.scene)).not.toContain("todo");
            expect(Object.keys(about.mcp.scene)).not.toContain("inProgress");
        }
    );

    it("holds the card's room in a column the card is not in", () => {
        expect(scene).toMatch(
            /<div\s+className=\{cn\(\s*TASK_CARD_CLASS,\s*"invisible"\s*\)\}\s*>\s*\{card\}/
        );
    });

    it("holds a typed line's room with its whole text under the typed part", () => {
        expect(scene).toMatch(
            /<span className="invisible">\{text\}<\/span>\s*<span>\s*\{typed\}/
        );
    });
});
