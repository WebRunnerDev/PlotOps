import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { listFunctions } from "./check-edge-functions.ts";
import {
    checkDeployedFunctions,
    parseDeployedFunctions,
    probeFunctions,
    readVerifyJwt,
} from "./edge-deploy-check.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("readVerifyJwt", () => {
    const toml = [
        "[functions.hook]",
        "verify_jwt = false",
        'import_map = "./functions/hook/deno.json"',
        "",
        "[functions.app]",
        "verify_jwt = true",
        "",
        "[functions.bare]",
        'import_map = "./x"',
        "[edge_runtime]",
        "verify_jwt = false",
    ].join("\n");

    it("reads the flag of the named section", () => {
        expect(readVerifyJwt(toml, "hook")).toBe(false);
        expect(readVerifyJwt(toml, "app")).toBe(true);
    });

    it("defaults to true and does not read the next section", () => {
        expect(readVerifyJwt(toml, "bare")).toBe(true);
        expect(readVerifyJwt(toml, "absent")).toBe(true);
    });

    it("keeps only the webhook and CSP reports public in the real config", () => {
        // Callers without a Supabase JWT: GitHub (HMAC-signed) and browsers
        // posting CSP violation reports.
        const publicFunctions = new Set(["csp-report", "github-webhook"]);
        const config = readFileSync(
            path.join(root, "supabase/config.toml"),
            "utf8"
        );
        for (const name of listFunctions(
            path.join(root, "supabase/functions")
        )) {
            expect(readVerifyJwt(config, name), name).toBe(
                !publicFunctions.has(name)
            );
        }
    });
});

describe("parseDeployedFunctions", () => {
    it("keeps slug, status and verify_jwt", () => {
        const raw = JSON.stringify([
            { slug: "a", status: "ACTIVE", verify_jwt: false, version: 3 },
            { slug: "b", status: "REMOVED" },
            { name: "no-slug" },
        ]);
        expect(parseDeployedFunctions(raw)).toEqual([
            { slug: "a", status: "ACTIVE", verifyJwt: false },
            { slug: "b", status: "REMOVED", verifyJwt: true },
        ]);
    });

    it("rejects output that is not a list", () => {
        expect(() => parseDeployedFunctions("{}")).toThrow(TypeError);
    });
});

describe("checkDeployedFunctions", () => {
    const local = [
        { name: "hook", verifyJwt: false },
        { name: "app", verifyJwt: true },
    ];

    it("passes when every function is active with the same verify_jwt", () => {
        const report = checkDeployedFunctions(local, [
            { slug: "hook", status: "ACTIVE", verifyJwt: false },
            { slug: "app", status: "ACTIVE", verifyJwt: true },
            { slug: "old", status: "ACTIVE", verifyJwt: true },
        ]);
        expect(report.ok).toBe(true);
        expect(report.lines).toEqual([
            "ok    hook",
            "ok    app",
            "note  old: in prod only, not in the repo",
        ]);
    });

    it("fails on a missing, inactive or JWT-mismatched function", () => {
        const report = checkDeployedFunctions(
            [...local, { name: "new", verifyJwt: true }],
            [
                { slug: "hook", status: "ACTIVE", verifyJwt: true },
                { slug: "app", status: "THROTTLED", verifyJwt: true },
            ]
        );
        expect(report.ok).toBe(false);
        expect(report.lines).toEqual([
            "FAIL  hook: verify_jwt is true in prod, false in config.toml",
            "FAIL  app: status THROTTLED",
            "FAIL  new: not deployed",
        ]);
    });
});

describe("probeFunctions", () => {
    it("expects 403 from the CORS guard and fails on anything else", async () => {
        const calls: Array<{ init?: RequestInit; url: string }> = [];
        const statuses: Record<string, number> = { a: 403, b: 503 };
        const fakeFetch = (async (url: string, init?: RequestInit) => {
            calls.push({ init, url });
            const name = url.split("/").at(-1) ?? "";
            if (name === "c") throw new Error("network down");
            return new Response(null, { status: statuses[name] ?? 500 });
        }) as typeof fetch;

        const report = await probeFunctions(["a", "b", "c"], "ref", fakeFetch);

        expect(report.ok).toBe(false);
        expect(report.lines).toEqual([
            "ok    a answers",
            "FAIL  b: preflight got 503, expected 403 from _shared/cors.ts",
            "FAIL  c: preflight got network down, expected 403 from _shared/cors.ts",
        ]);
        expect(calls[0]?.url).toBe("https://ref.supabase.co/functions/v1/a");
        expect(calls[0]?.init?.method).toBe("OPTIONS");
        expect(calls[0]?.init?.headers).toEqual({
            Origin: "https://deploy-smoke.invalid",
        });
    });
});
