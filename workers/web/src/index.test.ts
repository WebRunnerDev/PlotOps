import { describe, expect, it } from "vitest";

import worker from "./index.ts";

/** The Worker with an assets binding that answers every request with `response`. */
function serve(response: Response, url = "https://plotops.test/sign-in") {
    return worker.fetch(new Request(url), {
        ASSETS: { fetch: () => Promise.resolve(response) },
    });
}

describe("plotops-web Worker", () => {
    it("answers with the asset response for a page", async () => {
        const response = await serve(
            new Response("<html>", {
                headers: { "x-frame-options": "DENY" },
                status: 200,
            })
        );

        expect(response.status).toBe(200);
        expect(response.headers.get("x-frame-options")).toBe("DENY");
        expect(await response.text()).toBe("<html>");
    });

    it("makes the trailing-slash redirect of a prerendered page permanent (308), as Pages answers", async () => {
        const response = await serve(
            new Response(undefined, {
                headers: { location: "/sign-in/", "x-frame-options": "DENY" },
                status: 307,
            })
        );

        expect(response.status).toBe(308);
        expect(response.headers.get("location")).toBe("/sign-in/");
        expect(response.headers.get("x-frame-options")).toBe("DENY");
    });

    it("keeps a not-found page out of every cache (no-store), as Pages answers", async () => {
        const response = await serve(
            new Response("<html>", {
                headers: {
                    "cache-control": "public, max-age=0, must-revalidate",
                    "x-frame-options": "DENY",
                },
                status: 404,
            }),
            "https://plotops.test/definitely-not-a-route"
        );

        expect(response.status).toBe(404);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("x-frame-options")).toBe("DENY");
        expect(await response.text()).toBe("<html>");
    });
});
