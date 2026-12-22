// Rule: the URL a public page names as canonical, and each URL in
// public/sitemap.xml, is answered by the frontend Worker itself, never with a
// redirect. Search Console drops a sitemap URL that redirects ("Page with
// redirect"), and a canonical that redirects contradicts the page it names.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { initSsgI18n } from "@/app/ssg/i18n";
import {
    PLOTOPS_PUBLIC_PATHS,
    PLOTOPS_SITE_ORIGIN,
} from "@/shared/config/site";
import { getPublicPageSeo } from "@/shared/lib/public-page-seo";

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
            canonicalPaths
                .map((canonical) => `${PLOTOPS_SITE_ORIGIN}${canonical}`)
                .toSorted()
        );
    });

    it.each(canonicalPaths.filter((canonical) => canonical !== "/"))(
        "names %s without a trailing slash",
        (canonical) => {
            expect(canonical).not.toMatch(/\/$/);
        }
    );

    it("serves a prerendered page at its path without a trailing slash", () => {
        // `/x/index.html` answers `/x` with 200 only under
        // drop-trailing-slash; auto-trailing-slash redirects `/x` to `/x/`.
        expect(read("workers/web/wrangler.toml")).toMatch(
            /^html_handling = "drop-trailing-slash"$/m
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
