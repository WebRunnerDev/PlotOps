import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("guest sprints provider seam", () => {
    it("hooks resolve Sprint providers from Guest Mode detection", () => {
        const hooks = readFileSync(
            path.join(dirname, "../model/use-sprints.ts"),
            "utf8"
        );

        expect(hooks).toMatch(/resolveSprintsProvider\(isGuest\(\)\)/);
        expect(hooks).toMatch(/from "@\/features\/guest-mode"/);
        expect(hooks).not.toMatch(
            /from "@\/features\/sprints\/api\/sprints-api"/
        );
        expect(hooks).not.toMatch(/isGuestSession/);
    });
});
