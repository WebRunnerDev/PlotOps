#!/usr/bin/env node
/**
 * Post-build SSG for public routes via react-dom/server (no browser).
 * Paths must stay in sync with PLOTOPS_PUBLIC_PATHS in src/shared/config/site.ts.
 * The frontend Worker's assets serve each `dist/<route>/index.html` by plain
 * file matching (`/x/` gets a 308 to `/x`), so the prerendered routes need no
 * `_redirects` rule.
 *
 * Also writes `404.html` — the Vite shell (default title, empty #root). It is
 * the not-found page (`not_found_handling = "404-page"`,
 * workers/web/wrangler.toml), and `_redirects` rewrites the
 * router's SPA routes (`/home`, `/home/`, `/projects/*`, …) to it with 200, so
 * app routes do not inherit login SEO from prerendered `/`. Paths outside
 * those rules (`/projects`, `/home/garbage`) get 404; dead paths under a splat
 * (`/projects/x/garbage`) get 200 and the app's not-found screen.
 * Rewrite to `/404`, never to `/404.html`, and add no `/*` catch-all: pretty
 * URLs answer `*.html` with a redirect to the extensionless path. The old
 * `/* /spa.html 200` catch-all became an infinite 308 loop and was removed in
 * PR #259; a catch-all to `/404.html` would loop the same way.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const buildDirectory = path.join(root, "dist");
const ssrEntry = path.join(root, "dist-ssr", "render-route.js");

async function main() {
    const templatePath = path.join(buildDirectory, "index.html");
    const template = await readFile(templatePath, "utf8");

    // SPA shell before public routes overwrite index.html with login SSG.
    // Top-level 404.html is the not-found page, returned with 404 for unknown
    // paths; `_redirects` serves it with 200 for the SPA routes.
    const notFoundPath = path.join(buildDirectory, "404.html");
    await writeFile(notFoundPath, template, "utf8");
    console.log(
        `  → ${path.relative(root, notFoundPath)} (SPA not-found shell)`
    );

    if (process.env.SKIP_PRERENDER === "true") {
        console.log("SKIP_PRERENDER=true — skipping public-route SSG.");
        return;
    }

    const ssg = await import(pathToFileURL(ssrEntry).href);
    const {
        getSeoForPublicRoute,
        patchPrerenderedHtml,
        PLOTOPS_PUBLIC_PATHS,
        renderPublicRoute,
    } = ssg;

    for (const route of PLOTOPS_PUBLIC_PATHS) {
        console.log(`SSG ${route}…`);

        const appHtml = await renderPublicRoute(route);
        const seo = getSeoForPublicRoute(route);
        const html = patchPrerenderedHtml(template, appHtml, seo);
        const outFile = outputFileForRoute(route);

        await mkdir(path.dirname(outFile), { recursive: true });
        await writeFile(outFile, html, "utf8");

        console.log(`  → ${path.relative(root, outFile)}`);
    }

    console.log("SSG complete.");
}

/**
 * @param {string} route
 */
function outputFileForRoute(route) {
    if (route === "/") {
        return path.join(buildDirectory, "index.html");
    }

    return path.join(buildDirectory, route.slice(1), "index.html");
}

try {
    await main();
} catch (error) {
    console.error(error);
    process.exit(1);
}
