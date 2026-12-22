// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from "vitest";

import { renderPublicRoute } from "./render-route";

/**
 * The prerendered `/about` (what a crawler and a signed-out visitor get
 * first): one main landmark, the sticky header beside it rather than inside
 * it, and a skip link from the top of the page to the main content.
 */
describe("prerendered About page", () => {
    let html = "";

    beforeAll(async () => {
        html = await renderPublicRoute("/about");
    }, 30_000);

    it("has exactly one main landmark", () => {
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
    });

    it("puts the header before the main landmark, not inside it", () => {
        const header = html.indexOf("<header");
        const main = html.indexOf("<main");

        expect(header).toBeGreaterThan(-1);
        expect(main).toBeGreaterThan(header);
        expect(html.slice(header, main)).toContain("</header>");
    });

    it("starts with a skip link to the main landmark", () => {
        const id = /<main[^>]*\bid="([^"]+)"/.exec(html)?.[1];

        expect(id).toBeTruthy();
        expect(html.indexOf(`href="#${id}"`)).toBeGreaterThan(-1);
        expect(html.indexOf(`href="#${id}"`)).toBeLessThan(
            html.indexOf("<header")
        );
    });
});
