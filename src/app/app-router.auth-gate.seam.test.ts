import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** Each `useEffect(() => { … }, [deps])`: its body and dependency list. */
function effects(source: string): { body: string; deps?: string[] }[] {
    return [...source.matchAll(/useEffect\(\s*\(\)\s*=>\s*\{/g)].map(
        (match) => {
            const bodyStart = match.index + match[0].length;
            let depth = 1;
            let index = bodyStart;
            for (; index < source.length && depth > 0; index++) {
                if (source[index] === "{") depth++;
                if (source[index] === "}") depth--;
            }
            const deps = /^\s*,\s*\[([^\]]*)\]\s*\)/.exec(
                source.slice(index)
            )?.[1];
            return {
                body: source.slice(bodyStart, index - 1),
                deps: deps
                    ?.split(",")
                    .map((dependency) => dependency.trim())
                    .filter(Boolean),
            };
        }
    );
}

describe("AppRouter auth gate seam", () => {
    const source = fs.readFileSync(
        path.join(dirname, "app-router.tsx"),
        "utf8"
    );

    it("invalidates the router when the signed-in user changes so beforeLoad re-gates to sign-in", () => {
        const effect = effects(source).find(({ body }) =>
            body.includes("router.invalidate(")
        );
        expect(effect, "router.invalidate effect").toBeDefined();
        // Keyed on the id: on tab focus auth-js emits SIGNED_IN
        // (_recoverAndRefresh), and USER_UPDATED, each with a new `user`
        // object for the same user; that must not reload every route. Reading
        // `auth.user` in the body would also go stale against these deps.
        expect(effect?.deps).toContain("userId");
        expect(effect?.deps).not.toContain("auth.user");
        expect(effect?.body).not.toMatch(/\bauth\.user\b/);
    });

    it("clears the git query cache on sign-out, keyed on the user id", () => {
        const effect = effects(source).find(
            ({ body }) =>
                body.includes("clearGitQueryCache(") && /\buserId\b/.test(body)
        );
        expect(effect, "clearGitQueryCache sign-out effect").toBeDefined();
        expect(effect?.deps).toEqual(["userId"]);
        expect(effect?.body).not.toMatch(/\bauth\.user\b/);
    });

    it("skips invalidate while auth is booting so beforeLoad never sees auth: undefined", () => {
        expect(source).toMatch(
            /if\s*\(\s*auth\.isLoading\s*\|\|\s*showBoot\s*\)\s*return;/
        );
        expect(source).toMatch(/router\.invalidate\(/);
    });

    it("keeps BootScreen cover until signed-in users leave auth entry paths", () => {
        expect(source).toMatch(/rewriteAuthEntryLocation/);
        expect(source).toMatch(/authEntryResolved/);
        expect(source).toMatch(/isAuthEntryPath/);
        expect(source).toMatch(/shouldCoverAuthEntry/);
    });
});
