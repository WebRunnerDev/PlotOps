import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "../../..");

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), "utf8");
}

describe("seo seam", () => {
    it("ships crawl assets in public/", () => {
        expect(read("public/robots.txt")).toMatch(/Sitemap:/);
        expect(read("public/robots.txt")).toMatch(/Allow: \/privacy/);
        expect(read("public/sitemap.xml")).toMatch(
            /<loc>https:\/\/plotops\.webrunner\.dev\/<\/loc>/
        );
        expect(read("public/site.webmanifest")).toMatch(/"name": "PlotOps"/);
    });

    it("includes structured data and noscript fallback in index.html", () => {
        const html = read("index.html");

        expect(html).toMatch(/application\/ld\+json/);
        expect(html).toMatch(/WebApplication/);
        expect(html).toMatch(/<noscript>/);
        expect(html).toMatch(/hreflang="ru"/);
    });

    it("serves landing content at / instead of redirect-only index route", () => {
        const indexRoute = read("src/routes/index.tsx");

        expect(indexRoute).toMatch(/LoginForm/);
        expect(indexRoute).not.toMatch(/to: "\/sign-in"/);
        expect(indexRoute).toMatch(/AuthPageSeo path="\/"/);
    });

    it("exposes marketing intro on auth shell for crawlable product copy", () => {
        const shell = read(
            "src/widgets/auth-page-shell/ui/auth-page-shell.tsx"
        );
        const intro = read(
            "src/widgets/auth-page-shell/ui/auth-marketing-intro.tsx"
        );

        expect(shell).toMatch(/AuthMarketingIntro/);
        expect(intro).toMatch(/<h1/);
        expect(intro).toMatch(/marketing\.features/);
    });

    it("updates head tags per legal document route", () => {
        const legalPage = read("src/features/legal/ui/legal-document-page.tsx");

        expect(legalPage).toMatch(/LegalPageSeo/);
    });

    it("generates public routes at build time via react-dom/server SSG", () => {
        const script = read("scripts/ssg.mjs");
        const renderRoute = read("src/app/ssg/render-route.tsx");
        const site = read("src/shared/config/site.ts");
        const packageJson = read("package.json");

        expect(script).toMatch(/renderPublicRoute/);
        expect(renderRoute).toMatch(/renderRouterToString/);
        expect(site).toMatch(/PLOTOPS_PUBLIC_PATHS/);
        expect(packageJson).toMatch(/scripts\/ssg\.mjs/);
        expect(packageJson).toMatch(/vite\.config\.ssg\.ts/);
    });

    it("serves prerendered HTML without Cloudflare _redirects rules", () => {
        const redirects = read("public/_redirects");
        const script = read("scripts/ssg.mjs");

        // The static assets (Workers; Pages before) serve /sign-in/index.html
        // by plain matching; a 200 rule to an .html target only adds a
        // pretty-URL 308, or a loop the asset host ignores.
        expect(redirects).not.toMatch(/^[^#\n]*\/index\.html/m);
        // Catch-all to *.html 200 loops with the static assets' pretty URLs
        // (308 /spa…).
        expect(redirects).not.toMatch(/\/\*\s+\/(?:spa|404|index)\.html/);
        expect(script).toMatch(/404\.html/);
    });

    it("resets document title in the authenticated app shell", () => {
        const mainLayout = read("src/widgets/main-layout/ui/main-layout.tsx");
        const pageSeo = read("src/shared/lib/page-seo-config.ts");
        const appShellSeo = read("src/features/app-shell/ui/app-shell-seo.tsx");
        const appShellPage = read("src/shared/lib/app-shell-page.ts");

        expect(mainLayout).toMatch(/AppShellSeo/);
        expect(pageSeo).toMatch(/buildAppShellSeo/);
        expect(appShellPage).toMatch(
            /\$\{PLOTOPS_SITE_NAME\} — \$\{PLOTOPS_SITE_TAGLINE\}/
        );
        expect(appShellSeo).toMatch(/parseAppShellPath/);
        expect(appShellSeo).toMatch(/boardName/);
    });
});
