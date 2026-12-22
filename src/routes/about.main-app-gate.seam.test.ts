import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..", "..");

// What the checks do is `mainAppRouteGate`'s, tested with it. Here: both
// pages that show the app chrome run them, by that name.
describe("app chrome gate", () => {
    it.each(["src/routes/(main)/route.tsx", "src/routes/about.tsx"])(
        "%s runs the app chrome's checks through mainAppRouteGate",
        (file) => {
            expect(readFileSync(path.join(root, file), "utf8")).toMatch(
                /await mainAppRouteGate\(\{ context, location \}\)/
            );
        }
    );
});
