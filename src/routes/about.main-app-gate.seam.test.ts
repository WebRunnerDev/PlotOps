import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..", "..");

function source(file: string) {
    return readFileSync(path.join(root, file), "utf8");
}

// What the checks do is `mainAppRouteGate`'s, tested with it. Here: both
// pages that show the app chrome run them, by that name, and each decides
// where a visitor without access goes.
describe("app chrome gate", () => {
    it.each(["src/routes/(main)/route.tsx", "src/routes/about.tsx"])(
        "%s runs the app chrome's checks through mainAppRouteGate",
        (file) => {
            expect(source(file)).toMatch(/mainAppRouteGate\(/);
        }
    );

    it("(main) sends a visitor without access, a dead session included, to sign-in", () => {
        expect(source("src/routes/(main)/route.tsx")).toMatch(
            /"no-access"[\s\S]*redirect\(\{\s*to: "\/sign-in"/
        );
    });
});
