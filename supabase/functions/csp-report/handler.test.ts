import { describe, expect, it, vi } from "vitest";

import {
    CLOUDFLARE_JSD_SAMPLE,
    createCspReportHandler,
    CSP_REPORT_MAX_BODY_BYTES,
} from "./handler";

const APP_ORIGIN = "https://plotops.webrunner.dev";

function post(body: string, contentType = "application/reports+json") {
    return new Request("https://edge.test/csp-report", {
        body,
        headers: { "Content-Type": contentType, Origin: APP_ORIGIN },
        method: "POST",
    });
}

function setup() {
    const log = vi.fn();
    const handler = createCspReportHandler({
        cors: { allowedOrigins: [APP_ORIGIN], allowHeaders: "content-type" },
        log,
    });
    const logged = () =>
        log.mock.calls.map(([line]) => JSON.parse(line as string) as unknown);
    return { handler, logged };
}

const reportingApiBody = [
    {
        age: 10,
        body: {
            blockedURL: "https://evil.example/x.js?token=secret",
            disposition: "enforce",
            documentURL: "https://plotops.webrunner.dev/invite/abc?code=1#h",
            effectiveDirective: "script-src-elem",
            lineNumber: 3,
            sourceFile: "https://plotops.webrunner.dev/assets/index.js",
        },
        type: "csp-violation",
        url: "https://plotops.webrunner.dev/",
    },
    { body: {}, type: "deprecation", url: "https://plotops.webrunner.dev/" },
];

describe("csp-report", () => {
    it("logs Reporting API violations without query strings", async () => {
        const { handler, logged } = setup();

        const response = await handler(post(JSON.stringify(reportingApiBody)));

        expect(response.status).toBe(204);
        expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
            APP_ORIGIN
        );
        expect(logged()).toEqual([
            {
                blocked: "https://evil.example/x.js",
                directive: "script-src-elem",
                disposition: "enforce",
                document: "https://plotops.webrunner.dev/invite/abc",
                line: 3,
                reason: "csp_violation",
                sample: null,
                source: "https://plotops.webrunner.dev/assets/index.js",
            },
        ]);
    });

    it("logs legacy report-uri bodies", async () => {
        const { handler, logged } = setup();

        const response = await handler(
            post(
                JSON.stringify({
                    "csp-report": {
                        "blocked-uri": "inline",
                        "document-uri": "https://plotops.webrunner.dev/",
                        "script-sample": "alert(1)",
                        "violated-directive": "script-src-elem",
                    },
                }),
                "application/csp-report"
            )
        );

        expect(response.status).toBe(204);
        expect(logged()).toEqual([
            expect.objectContaining({
                blocked: "inline",
                directive: "script-src-elem",
                sample: "alert(1)",
            }),
        ]);
    });

    it("skips Cloudflare's injected JavaScript-detections script", async () => {
        const { handler, logged } = setup();

        const response = await handler(
            post(
                JSON.stringify([
                    {
                        body: {
                            blockedURL: "inline",
                            documentURL: "https://plotops.webrunner.dev/",
                            effectiveDirective: "script-src-elem",
                            sample: CLOUDFLARE_JSD_SAMPLE,
                        },
                        type: "csp-violation",
                    },
                ])
            )
        );

        expect(response.status).toBe(204);
        expect(logged()).toEqual([]);
    });

    it("rejects bodies that carry no CSP violation", async () => {
        const { handler, logged } = setup();
        const statusOf = async (body: string) => {
            const response = await handler(post(body));
            return response.status;
        };

        expect(await statusOf("not json")).toBe(400);
        expect(await statusOf("{}")).toBe(400);
        expect(await statusOf(JSON.stringify([{ type: "deprecation" }]))).toBe(
            400
        );
        expect(logged()).toEqual([]);
    });

    it("refuses oversized bodies and other methods", async () => {
        const { handler } = setup();

        const tooBig = await handler(
            post("x".repeat(CSP_REPORT_MAX_BODY_BYTES + 1))
        );
        const get = await handler(
            new Request("https://edge.test/csp-report", { method: "GET" })
        );

        expect(tooBig.status).toBe(413);
        expect(get.status).toBe(405);
    });

    it("answers the app's preflight and refuses foreign origins", async () => {
        const { handler } = setup();
        const preflight = (origin: string) =>
            handler(
                new Request("https://edge.test/csp-report", {
                    headers: { Origin: origin },
                    method: "OPTIONS",
                })
            );

        const app = await preflight(APP_ORIGIN);
        const foreign = await preflight("https://deploy-smoke.invalid");

        expect(app.status).toBe(204);
        expect(foreign.status).toBe(403);
    });
});
