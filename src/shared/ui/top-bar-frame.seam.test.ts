import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..", "..", "..");

// The app's top bar and the public About header are one bar: its frame and
// brand link are written once, in `top-bar-frame.tsx`.
describe("top bar frame", () => {
    it.each([
        "src/widgets/top-bar/ui/top-bar.tsx",
        "src/widgets/about-page/ui/public-about-page.tsx",
    ])("%s draws its bar with TopBarFrame and TopBarBrandLink", (file) => {
        const source = readFileSync(path.join(root, file), "utf8");

        expect(source).toMatch(/<TopBarFrame[\s>]/);
        expect(source).toMatch(/<TopBarBrandLink[\s/]/);
        expect(source).not.toMatch(/backdrop-blur-md/);
        expect(source).not.toMatch(/font-mono text-sm font-semibold/);
    });
});
