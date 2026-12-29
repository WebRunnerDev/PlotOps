import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * The JS a public page downloads before anything is clicked: its entry script
 * and every modulepreload. The prerendered pages and the SPA shell share one
 * entry, so a library that joins it is paid for on the first visit (TASK-199).
 */
const ENTRY_PAGES = ["/", "/sign-in"];

// ~1.53 MB on 18.12.2026 (from 2.13 MB). Raise it only with a reason in the PR.
const ENTRY_BUDGET_BYTES = 1_600_000;

/**
 * A string each library leaves in its minified code, checked against a build
 * that has it in the entry (or in its own chunk): it goes red if the library
 * comes back.
 */
const KEPT_OUT = [
    ["dnd-kit", "DndDescribedBy"],
    ["motion", "data-framer-appear-id"],
    ["react-day-picker", "rdp-"],
    ["@tanstack/react-table", "getCoreRowModel"],
    // d3-shape draws through d3-path; minifying drops d3-shape's own names.
    ["d3-shape (d3-path)", "invalid digits"],
    ["TaskDrawer", "task-peek-open-on-board"],
] as const;

async function entryScripts(request: APIRequestContext, page: string) {
    const response = await request.get(page);
    const html = await response.text();
    const urls = [
        ...html.matchAll(/<script[^>]+src="(\/assets\/[^"]+\.js)"/g),
        ...html.matchAll(
            /<link[^>]+rel="modulepreload"[^>]+href="(\/assets\/[^"]+\.js)"/g
        ),
    ].map((match) => match[1]!);
    return Promise.all(
        urls.map(async (url) => {
            const script = await request.get(url);
            return script.text();
        })
    );
}

test.describe("Entry bundle budget", () => {
    // The bytes are the same in every browser: one run is enough.
    test.skip(({ browserName }) => browserName !== "chromium");

    for (const page of ENTRY_PAGES) {
        test(`${page} downloads at most the entry budget before any click`, async ({
            request,
        }) => {
            const scripts = await entryScripts(request, page);
            const bytes = scripts.reduce(
                (sum, code) => sum + Buffer.byteLength(code),
                0
            );

            // The bundler may put the entry in one file; none is a page misread.
            expect(scripts.length).toBeGreaterThan(0);
            expect(bytes).toBeLessThan(ENTRY_BUDGET_BYTES);
        });

        test.describe(`${page} keeps heavy code out of its entry`, () => {
            for (const [library, signature] of KEPT_OUT) {
                test(library, async ({ request }) => {
                    const scripts = await entryScripts(request, page);
                    const code = scripts.join("\n");

                    // Booleans: a failed toContain would print ~2 MB of code.
                    expect(code.includes("createRoot")).toBe(true);
                    expect(code.includes(signature)).toBe(false);
                });
            }
        });
    }
});
