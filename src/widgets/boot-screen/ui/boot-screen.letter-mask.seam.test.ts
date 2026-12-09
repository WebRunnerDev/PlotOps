import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Each brand letter rises out of its own mask. With tracking-tighter the mask
 * is narrower than the glyph, so clipping on both axes cut off the right edge
 * of the final "s". The mask must clip vertically only.
 */
describe("BootScreen brand letter mask", () => {
    it("clips the letter rise on the y axis only", () => {
        const source = readFileSync(
            path.join(dirname, "boot-screen.tsx"),
            "utf8"
        );

        expect(source).toMatch(/inline-block overflow-y-clip/);
        expect(source).not.toMatch(/inline-block overflow-hidden/);
    });
});
