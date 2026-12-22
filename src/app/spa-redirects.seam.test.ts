// Rule: a guard that derives its expectations from another source lists the
// shapes it parses and fails on any input it cannot classify, instead of
// skipping it. Here: route paths from `routeTree.gen.ts` (a top-level param
// throws rather than getting a rule).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PLOTOPS_PUBLIC_PATHS } from "@/shared/config/site";

/**
 * Router ↔ `public/_redirects` drift guard. The frontend Worker's static
 * assets (`not_found_handling = "404-page"`, workers/web/wrangler.toml)
 * answer 404 for every path without a file or a rule, so each SPA route needs
 * an explicit 200 rewrite to the SPA shell. The router's paths come from the generated
 * `routeTree.gen.ts` (checked in, rebuilt from `src/routes`), and the rule set
 * is derived from them exactly: a route without params gets an exact rule, a
 * route with params gets a splat rule on the literal prefix before its first
 * param. Paths the router does not have keep 404, apart from deeper paths
 * under a splat (`/projects/x/garbage`), which the app's not-found screen
 * handles.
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

/** Every full path in `FileRoutesByFullPath`. */
function routerPaths(): string[] {
    const source = read("src/app/routeTree.gen.ts");
    const block = /export interface FileRoutesByFullPath \{([^}]*)\}/.exec(
        source
    )?.[1];
    if (!block) throw new Error("FileRoutesByFullPath not found");
    return [...block.matchAll(/^\s*'([^']+)':/gm)].map(
        (match) => match[1] ?? ""
    );
}

const SPA_SHELL = "/404";

const publicPaths = new Set<string>(PLOTOPS_PUBLIC_PATHS);

function isSplat(from: string) {
    return from.includes("*") || from.includes(":");
}

/**
 * The `_redirects` sources that rewrite router paths to the SPA shell: an
 * exact path (plus its trailing-slash form) for a route without params, and
 * `/<literal prefix>/*` for a route with params. Prerendered public paths are
 * skipped; exact paths a splat already covers are dropped.
 */
function spaRewriteSources(paths: readonly string[]): string[] {
    const sources = new Set<string>();
    for (const fullPath of paths) {
        if (publicPaths.has(fullPath)) continue;
        const segments = fullPath.split("/").filter(Boolean);
        const firstParameter = segments.findIndex((segment) =>
            segment.startsWith("$")
        );
        if (firstParameter === 0) {
            throw new Error(
                `Route "${fullPath}" has a param or catch-all at the top level. ` +
                    "It matches any first path segment, so it needs a " +
                    "deliberate public/_redirects design: a `/*` rule would " +
                    "turn every unknown path into 200 and is banned below."
            );
        }
        if (firstParameter === -1) {
            const exact = `/${segments.join("/")}`;
            sources.add(exact).add(`${exact}/`);
        } else {
            sources.add(`/${segments.slice(0, firstParameter).join("/")}/*`);
        }
    }
    const splatPrefixes = [...sources]
        .filter((source) => source.endsWith("/*"))
        .map((source) => source.slice(0, -1));
    return [...sources]
        .filter(
            (source) =>
                source.endsWith("/*") ||
                !splatPrefixes.some((prefix) => source.startsWith(prefix))
        )
        .toSorted();
}

describe("Static assets _redirects", () => {
    it("derives exact rules for routes without params and splats under params", () => {
        expect(
            spaRewriteSources([
                "/",
                "/sign-in",
                "/home",
                "/oauth/consent",
                "/invite/$token",
                "/projects/$projectId",
                "/projects/$projectId/boards/$boardId",
                "/projects/new",
            ])
        ).toEqual([
            "/home",
            "/home/",
            "/invite/*",
            "/oauth/consent",
            "/oauth/consent/",
            "/projects/*",
        ]);
    });

    it.each(["/$lang", "/$lang/settings", "/$"])(
        "refuses to derive a rule for the top-level param route %s",
        (route) => {
            expect(() => spaRewriteSources([route])).toThrow(
                /deliberate public\/_redirects design/
            );
        }
    );

    it("rewrites exactly the router's SPA routes to the SPA shell with 200", () => {
        const shellSources = redirectRules()
            .filter((rule) => rule.to === SPA_SHELL && rule.status === "200")
            .map((rule) => rule.from)
            .toSorted();

        expect(shellSources).toEqual(spaRewriteSources(routerPaths()));
    });

    it("has no catch-all rule", () => {
        expect(redirectRules().map((rule) => rule.from)).not.toContain("/*");
    });

    it("rewrites with 200 only to the SPA shell", () => {
        // Pretty URLs (`html_handling`) answer `/x.html` with a redirect to
        // `/x` and `/x/index.html` with one to `/x/`, so a 200 rule to a `.html` target
        // redirects instead of rewriting, and loops when the rule matches the
        // stripped path again (wrangler flags and ignores such rules). The
        // prerendered pages need no rule: their files are served by plain
        // matching.
        const offShell = redirectRules().filter(
            (rule) => rule.status === "200" && rule.to !== SPA_SHELL
        );

        expect(offShell).toEqual([]);
    });

    it("has no rule for the prerendered pages", () => {
        const prerendered = new Set(
            PLOTOPS_PUBLIC_PATHS.flatMap((publicPath) =>
                publicPath === "/" ? [] : [publicPath, `${publicPath}/`]
            )
        );

        expect(
            redirectRules().filter((rule) => prerendered.has(rule.from))
        ).toEqual([]);
    });

    it("lists every static rule before the first splat rule", () => {
        // After the first splat or placeholder, every rule counts as dynamic
        // (limit 100), static or not.
        const rules = redirectRules();
        const firstSplat = rules.findIndex((rule) => isSplat(rule.from));
        const staticAfterSplat =
            firstSplat === -1
                ? []
                : rules.slice(firstSplat).filter((rule) => !isSplat(rule.from));

        expect(staticAfterSplat).toEqual([]);
    });
});
