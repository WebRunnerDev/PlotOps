import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("AppRouter boot screen seam", () => {
    it("overlays BootScreen above the router until auth entry is safe", () => {
        const source = fs.readFileSync(
            path.join(dirname, "app-router.tsx"),
            "utf8"
        );

        expect(source).toMatch(
            /import\s+\{\s*BootScreen,\s*useBootPresence,\s*useBootVisible,?\s*\}\s+from\s+"@\/widgets\/boot-screen"/
        );
        // Covers stay for their exit without motion (TASK-220).
        expect(source).toMatch(/useBootPresence\(\s*showCover,/);
        expect(source).toMatch(/exiting=\{cover\.exiting\}/);
        expect(source).toMatch(
            /const\s+showBoot\s*=\s*useBootVisible\(\s*auth\.isLoading\s*,\s*auth\.bootError\s*\)/
        );
        expect(source).toMatch(/shouldCoverAuthEntry/);
        expect(source).toMatch(/fixed inset-0/);
        expect(source).toMatch(/<BootScreen/);
        expect(source).toMatch(/mountApp/);
        // Must not mode=wait swap Boot off before Router redirects.
        expect(source).not.toMatch(/AnimatePresence\s+mode="wait"/);
        expect(source).not.toMatch(/animate-spin rounded-full/);
    });
});

// motion/react imports framer-motion as a namespace: any import from it puts
// all of motion in the entry, which the boot cover is part of (TASK-220).
describe("Boot cover without motion", () => {
    it.each([
        "app/app-router.tsx",
        "widgets/boot-screen/ui/boot-screen.tsx",
        "widgets/boot-screen/model/use-boot-presence.ts",
        "widgets/boot-screen/lib/next-boot-covers.ts",
    ])("%s imports nothing from motion", (file) => {
        const source = fs.readFileSync(path.join(dirname, "..", file), "utf8");

        expect(source).toMatch(/^export /m);
        expect(source).not.toMatch(
            /from\s+"(?:framer-motion|motion)(?:\/[^"]*)?"/
        );
    });
});
