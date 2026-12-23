import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.."
);

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

/** Where the MCP story shows (TASK-354). */
describe("MCP showcase placement", () => {
    it("shows the MCP card on the home page only in Guest Mode", () => {
        const source = read("src/features/projects/ui/teams-page.tsx");

        expect(source).toMatch(/const guest = useIsGuest\(\);/);
        expect(source).toMatch(/\{guest \? \(\s*<GuestMcpCard\b/);
    });

    it("puts the MCP section on the About page", () => {
        expect(
            read("src/widgets/about-page/ui/about-page-content.tsx")
        ).toMatch(/<McpAboutSection \/>/);
    });

    it("links the demo card to the About section's anchor", () => {
        const card = read("src/features/mcp-showcase/ui/guest-mcp-card.tsx");
        const section = read(
            "src/features/mcp-showcase/ui/mcp-about-section.tsx"
        );

        expect(card).toMatch(/hash=\{MCP_SECTION_ID\}\s+to="\/about"/);
        expect(section).toMatch(/id=\{MCP_SECTION_ID\}/);
    });
});
