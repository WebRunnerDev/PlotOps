import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("AuthProvider token refresh seam", () => {
    it("on a same-user token refresh updates only the session, not the user or Profile", () => {
        const source = fs.readFileSync(
            path.join(dirname, "auth-provider.tsx"),
            "utf8"
        );

        // The new session (fresh access token) is stored, then the branch
        // returns before the user and Profile are applied again.
        const handler = source.match(
            /setSession\(sessionToApply\);\s*if\s*\(\s*tokenRefreshKeepsUser\(\{([\s\S]*?)\}\)\s*\)\s*\{([\s\S]*?)\n\s*\}\s*applySessionUser\(nextUser\);\s*await loadProfile\(nextUser\);/
        );
        expect(handler, "setSession → keep branch → apply user").not.toBeNull();

        const [, input = "", body = ""] = handler ?? [];
        expect(input).toMatch(
            /appliedUserId:\s*sessionUserIdReference\.current/
        );
        expect(input).toMatch(/\bevent\b/);
        // A refresh that supersedes the boot event must still end the boot.
        expect(body).toMatch(/finishBoot\(\);\s*return;/);
        expect(body).not.toMatch(/applySessionUser|loadProfile|setUser/);
    });
});
