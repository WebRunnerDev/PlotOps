import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("AppRouter auth gate seam", () => {
    const source = fs.readFileSync(
        path.join(dirname, "app-router.tsx"),
        "utf8"
    );

    it("invalidates the router when the signed-in user changes so beforeLoad re-gates to sign-in", () => {
        const deps = source.match(
            /useEffect\(\s*\(\)\s*=>\s*\{[\s\S]*?router\.invalidate\([\s\S]*?\}\s*,\s*\[([^\]]*)\]/
        )?.[1];
        expect(deps, "router.invalidate effect deps").toBeDefined();
        // Keyed on the id: a token refresh's new `user` object for the same
        // user must not reload every route (it did, about hourly).
        expect(deps?.split(/,\s*/)).toContain("userId");
        expect(deps?.split(/,\s*/)).not.toContain("auth.user");
    });

    it("clears the git query cache on sign-out, keyed on the user id", () => {
        expect(source).toMatch(
            /useEffect\(\s*\(\)\s*=>\s*\{\s*if\s*\(\s*!userId\s*\)\s*\{\s*clearGitQueryCache\(queryClient\);\s*\}\s*\},\s*\[userId\]\);/
        );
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
