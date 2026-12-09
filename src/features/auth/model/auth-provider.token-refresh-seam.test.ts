import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** `{ a: x, b }` → `{ a: "x", b: "b" }` (values are single expressions). */
function objectEntries(literal: string): Record<string, string> {
    return Object.fromEntries(
        literal
            .split(",")
            .map((entry) => entry.trim())
            .filter(Boolean)
            .map((entry) => {
                const colon = entry.indexOf(":");
                return colon === -1
                    ? [entry, entry]
                    : [
                          entry.slice(0, colon).trim(),
                          entry.slice(colon + 1).trim(),
                      ];
            })
    );
}

describe("AuthProvider token refresh seam", () => {
    const source = fs.readFileSync(
        path.join(dirname, "auth-provider.tsx"),
        "utf8"
    );

    it("on a same-user token refresh updates only the session, not the user or Profile", () => {
        // The new session (fresh access token) is stored, then the branch
        // returns before the user and Profile are applied again.
        const handler = source.match(
            /setSession\(sessionToApply\);\s*if\s*\(\s*tokenRefreshKeepsUser\(\{([\s\S]*?)\}\)\s*\)\s*\{([\s\S]*?)\n\s*\}\s*applySessionUser\(nextUser\);\s*await loadProfile\(nextUser\);/
        );
        expect(handler, "setSession → keep branch → apply user").not.toBeNull();

        const body = handler?.[2] ?? "";
        expect(body).toMatch(/\breturn;/);
        expect(body).not.toMatch(/applySessionUser|loadProfile|setUser/);
    });

    it("feeds the keep rule the handler's own event, the incoming user and whether the boot finished", () => {
        const callback = source.match(
            /onAuthStateChange\(\(\s*(\w+)\s*,\s*(\w+)\s*\)\s*=>/
        );
        expect(callback, "onAuthStateChange callback").not.toBeNull();
        const [, eventParameter, sessionParameter] = callback ?? [];

        const input = source.match(
            /tokenRefreshKeepsUser\(\{([\s\S]*?)\}\)/
        )?.[1];
        expect(input, "tokenRefreshKeepsUser input").toBeDefined();
        const entries = objectEntries(input ?? "");

        expect(entries.appliedUserId).toBe("sessionUserIdReference.current");
        // The event this handler received, not a literal that always matches.
        expect(entries.event).toBe(eventParameter);
        // The user of the session that arrived with that event.
        expect(entries.nextUserId).toBe("nextUser?.id ?? null");
        expect(source).toMatch(
            /const nextUser = sessionToApply\?\.user \?\? null;/
        );
        expect(source).toMatch(
            new RegExp(String.raw`let sessionToApply = ${sessionParameter};`)
        );
        // A refresh during the boot (its Profile still loading) must take the
        // full path, which loads the Profile before it ends the boot.
        expect(entries.bootFinished).toBe("bootFinished");
        expect(source).toMatch(/let bootFinished = false;/);
        expect(source).toMatch(/bootFinished = true;/);
    });
});
