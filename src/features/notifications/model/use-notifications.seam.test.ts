import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("useNotificationsRealtime seam", () => {
    it("keeps its channel across a token refresh: the effect keys on the user id, not the user object", () => {
        const source = readFileSync(
            path.join(dirname, "use-notifications.ts"),
            "utf8"
        );

        const hook = source.match(
            /export function useNotificationsRealtime\(\) \{([\s\S]*?)\n\}/
        )?.[1];
        expect(hook, "useNotificationsRealtime body").toBeDefined();

        // TOKEN_REFRESHED hands out a new `user` object for the same user;
        // an effect on it removed and re-created the channel every hour.
        const deps = hook?.match(/\}, \[([^\]]*)\]\);\s*$/)?.[1];
        expect(deps, "effect dependency list").toBeDefined();
        expect(deps?.split(/,\s*/)).toContain("userId");
        expect(deps?.split(/,\s*/)).not.toContain("user");
    });
});
