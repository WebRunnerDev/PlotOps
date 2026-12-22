// Rule: the URL a public page names as canonical, and each URL in
// public/sitemap.xml, is answered by the frontend Worker itself, never with a
// redirect. Search Console drops a sitemap URL that redirects ("Page with
// redirect"), and a canonical that redirects contradicts the page it names.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { initSsgI18n } from "@/app/ssg/i18n";
import { PLOTOPS_PUBLIC_PATHS } from "@/shared/config/site";
import { getPublicPageSeo } from "@/shared/lib/public-page-seo";
import { canonicalUrlForPath } from "@/shared/lib/seo";

initSsgI18n();

const root = path.resolve(import.meta.dirname, "..", "..", "..");

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

const canonicalPaths = [
    ...new Set(
        PLOTOPS_PUBLIC_PATHS.map((page) => getPublicPageSeo(page).path ?? "/")
    ),
];

describe("crawl URLs", () => {
    it("lists in sitemap.xml exactly the canonical URL of each public page", () => {
        const sitemapUrls = [
            ...read("public/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g),
        ].map((match) => match[1]);

        expect(sitemapUrls.toSorted()).toEqual(
            canonicalPaths.map((page) => canonicalUrlForPath(page)).toSorted()
        );
    });

    it.each(canonicalPaths.filter((page) => page !== "/"))(
        "names the trailing-slash URL the Worker serves %s at",
        (page) => {
            expect(canonicalUrlForPath(page)).toMatch(new RegExp(`${page}/$`));
        }
    );

    it("keeps the Worker serving a prerendered page at its trailing-slash URL", () => {
        // auto-trailing-slash serves `/x/index.html` at `/x/` and redirects
        // `/x` there. Flipping it to drop-trailing-slash would loop for every
        // browser that cached prod's uncached 308 `/x` → `/x/`.
        expect(read("workers/web/wrangler.toml")).toMatch(
            /^html_handling = "auto-trailing-slash"$/m
        );
    });

    it.each([
        "GPTBot",
        "ClaudeBot",
        "Google-Extended",
        "Applebot-Extended",
        "meta-externalagent",
        "CCBot",
    ])("closes the whole site to the AI-training crawler %s", (agent) => {
        // A robots.txt group is its User-agent lines and the rules after
        // them, up to a blank line.
        const group = read("public/robots.txt")
            .split(/\n\s*\n/)
            .find((block) => block.includes(`User-agent: ${agent}\n`));

        expect(group).toMatch(/^Disallow: \/$/m);
    });
});
