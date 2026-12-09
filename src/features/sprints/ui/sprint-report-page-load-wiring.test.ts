import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin how the Sprint
// report hands focus on after Retry. The rule itself is
// `resolveRetryFocusStep` in `@/shared/lib/use-retry-focus`.
describe("SprintReportPage retry focus wiring", () => {
    const source = readFileSync(
        path.join(dirname, "sprint-report-page.tsx"),
        "utf8"
    );

    it("gives the report's heading the focus after a successful Retry", () => {
        expect(source).toMatch(
            /const \{ headingReference, markRetryPressed, retryReference \} =\s*useRetryFocus\(view\.kind\)/
        );
        expect(source).toMatch(/headingReference=\{headingReference\}/);
    });

    it("gives Retry back the focus when the report fails again", () => {
        expect(source).toMatch(/markRetryPressed\(\);/);
        expect(source).toMatch(/ref=\{retryReference\}/);
    });
});
