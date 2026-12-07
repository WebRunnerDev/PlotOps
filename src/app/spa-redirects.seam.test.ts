import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PLOTOPS_PUBLIC_PATHS } from "@/shared/config/site";

/**
 * Router ↔ `public/_redirects` drift guard. Cloudflare Pages answers 404 for
 * every path without a file or a rule, so each top-level SPA route prefix needs
 * an explicit 200 rewrite to the SPA shell. The router's paths come from the
 * generated `routeTree.gen.ts` (checked in, rebuilt from `src/routes`).
 */

const root = path.resolve(import.meta.dirname, "..", "..");

type RedirectRule = { from: string; status: string; to: string };

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

function redirectRules(): RedirectRule[] {
    return read("public/_redirects")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => {
            const [from = "", to = "", status = ""] = line.split(/\s+/);
            return { from, status, to };
        });
}

/** Top-level path segments of every route in `FileRoutesByFullPath`. */
function routerTopLevelSegments(): Set<string> {
    const source = read("src/app/routeTree.gen.ts");
    const block = /export interface FileRoutesByFullPath \{([^}]*)\}/.exec(
        source
    )?.[1];
    if (!block) throw new Error("FileRoutesByFullPath not found");
    const paths = [...block.matchAll(/^\s*'([^']+)':/gm)].map(
        (match) => match[1] ?? ""
    );
    return new Set(
        paths.map((fullPath) => fullPath.split("/")[1] ?? "").filter(Boolean)
    );
}

const SPA_SHELL = "/404";

const ssgSegments = new Set(
    PLOTOPS_PUBLIC_PATHS.map((publicPath) => publicPath.slice(1)).filter(
        Boolean
    )
);

const spaPrefixes = [...routerTopLevelSegments()].filter(
    (segment) => !ssgSegments.has(segment)
);

describe("Cloudflare Pages _redirects", () => {
    it("reads the SPA route prefixes from the router", () => {
        expect(spaPrefixes).toEqual(
            expect.arrayContaining(["home", "projects", "teams", "invite"])
        );
        expect(spaPrefixes).not.toContain("sign-in");
    });

    it("rewrites every SPA route prefix to the SPA shell with 200", () => {
        const rules = redirectRules();
        const missing = spaPrefixes.flatMap((segment) =>
            [`/${segment}`, `/${segment}/*`].filter(
                (from) =>
                    !rules.some(
                        (rule) =>
                            rule.from === from &&
                            rule.to === SPA_SHELL &&
                            rule.status === "200"
                    )
            )
        );

        expect(missing).toEqual([]);
    });

    it("rewrites no prefix the router does not have, so unknown paths stay 404", () => {
        const shellRules = redirectRules().filter(
            (rule) => rule.to === SPA_SHELL
        );
        const stale = shellRules
            .map((rule) => rule.from)
            .filter(
                (from) =>
                    !spaPrefixes.some(
                        (segment) =>
                            from === `/${segment}` || from === `/${segment}/*`
                    )
            );

        expect(shellRules.length).toBeGreaterThan(0);
        expect(stale).toEqual([]);
    });

    it("has no catch-all rule", () => {
        expect(redirectRules().map((rule) => rule.from)).not.toContain("/*");
    });

    it("never rewrites with 200 to a .html target from a splat", () => {
        // Pages pretty URLs answer `/x.html` with 308 → `/x`; a splat rule
        // that matches `/x` again loops forever.
        const looping = redirectRules().filter(
            (rule) => rule.from.includes("*") && rule.to.endsWith(".html")
        );

        expect(looping).toEqual([]);
    });
});
