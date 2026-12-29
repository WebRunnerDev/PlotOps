import { describe, expect, it } from "vitest";

import { patchPrerenderedHtml } from "./seo-html";

const TEMPLATE =
    '<html><head><title>x</title></head><body><div id="root"></div></body></html>';

describe("patchPrerenderedHtml", () => {
    it("keeps `$&` and `$'` in the page body as written", () => {
        const body = "<p>costs $& and $' each</p>";

        const html = patchPrerenderedHtml(TEMPLATE, body, {
            description: "d",
            title: "t",
        });

        expect(html).toContain(`<div id="root">${body}</div>`);
    });

    it("keeps `$'` in the title as written", () => {
        const html = patchPrerenderedHtml(TEMPLATE, "", {
            description: "d",
            title: "Only 5$' long",
        });

        expect(html).toContain("<title>Only 5$' long</title>");
    });

    it("keeps `$'` in a meta description as written", () => {
        const html = patchPrerenderedHtml(TEMPLATE, "", {
            description: "Only 5$' long",
            title: "t",
        });

        expect(html).toContain('name="description" content="Only 5$\' long"');
    });
});
