import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("useNotificationsRealtime seam", () => {
    it("keeps its channel for the same user: the effect keys on the user id, not the user object", () => {
        const source = readFileSync(
            path.join(dirname, "use-notifications.ts"),
            "utf8"
        );

        const hook = source.match(
            /export function useNotificationsRealtime\(\) \{([\s\S]*?)\n\}/
        )?.[1];
        expect(hook, "useNotificationsRealtime body").toBeDefined();

        // On tab focus auth-js emits SIGNED_IN (_recoverAndRefresh), and
        // USER_UPDATED, each with a new `user` object for the same user; an
        // effect on that object removed and re-created the channel.
        const effect = hook?.match(
            /useEffect\(\(\) => \{([\s\S]*?)\n {4}\}, \[([^\]]*)\]\);\s*$/
        );
        expect(effect, "useEffect body and dependency list").not.toBeNull();
        const [, body = "", deps = ""] = effect ?? [];
        expect(deps.split(/,\s*/)).toContain("userId");
        expect(deps.split(/,\s*/)).not.toContain("user");
        // Reading `user` in the body would go stale against these deps.
        expect(body).toMatch(/\buserId\b/);
        expect(body).not.toMatch(/\buser\b/);
    });
});
