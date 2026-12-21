import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("app root motion seam", () => {
    it('wraps the whole app in MotionConfig reducedMotion="user"', () => {
        const source = fs.readFileSync(path.join(dirname, "main.tsx"), "utf8");

        expect(source).toMatch(
            /<MotionConfig reducedMotion="user">\s*<AuthProvider[\s\S]*<\/AuthProvider>\s*<\/MotionConfig>/
        );
    });
});
