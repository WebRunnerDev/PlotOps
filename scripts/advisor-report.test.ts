import { describe, expect, it } from "vitest";

import {
    type AdvisorLint,
    formatAnnotations,
    formatLines,
    formatSummary,
    parseBaseline,
    parseLints,
    reportAdvisor,
} from "./advisor-report.ts";

const lint = (key: string, title = "RLS Disabled in Public"): AdvisorLint => ({
    cache_key: key,
    detail: `Table \`public.${key}\` is public, but RLS has not been enabled.`,
    name: "rls_disabled_in_public",
    remediation: "https://supabase.com/docs/guides/database/database-linter",
    title,
});

describe("parseLints", () => {
    it("reads nothing as no findings", () => {
        expect(parseLints("")).toEqual([]);
        expect(parseLints("\n")).toEqual([]);
    });

    it("keeps the fields the report uses from the CLI JSON", () => {
        const raw = JSON.stringify([
            {
                cache_key: "rls_disabled_in_public_public_tasks",
                categories: ["SECURITY"],
                detail: "d",
                level: "ERROR",
                name: "rls_disabled_in_public",
                remediation: "r",
                title: "t",
            },
        ]);
        expect(parseLints(raw)).toEqual([
            {
                cache_key: "rls_disabled_in_public_public_tasks",
                detail: "d",
                name: "rls_disabled_in_public",
                remediation: "r",
                title: "t",
            },
        ]);
    });

    it("rejects output that is not an array", () => {
        expect(() => parseLints('{"lints":[]}')).toThrow(/JSON array/);
    });
});

describe("parseBaseline", () => {
    it("is undefined when the baseline run left nothing", () => {
        expect(parseBaseline()).toBeUndefined();
        expect(parseBaseline("")).toBeUndefined();
    });

    it("reads an empty baseline as a clean prod, not a missing one", () => {
        expect(parseBaseline("[]")).toEqual(new Set());
    });

    it("rejects anything but an array of strings", () => {
        expect(() => parseBaseline("[1]")).toThrow(/array of strings/);
    });
});

describe("reportAdvisor", () => {
    it("passes with no findings", () => {
        const report = reportAdvisor([], new Set());
        expect(report.ok).toBe(true);
        expect(formatLines(report)).toEqual([
            "ok    No ERROR-level Security Advisor findings.",
        ]);
    });

    it("tells findings this release added from ones prod already had", () => {
        const report = reportAdvisor(
            [lint("old"), lint("added")],
            new Set(["old"])
        );
        expect(report.ok).toBe(false);
        expect(report.findings.map((f) => [f.cache_key, f.origin])).toEqual([
            ["old", "before"],
            ["added", "new"],
        ]);
        const lines = formatLines(report);
        expect(lines[0]).toMatch(
            /^FAIL {2}\[already in prod before this push\]/
        );
        expect(lines[1]).toMatch(/^FAIL {2}\[new in this release\]/);
        expect(lines).toContain(
            "1 finding(s) came with this release's migrations: fix them with a new migration."
        );
    });

    it("marks every finding as possibly new when there is no baseline", () => {
        const report = reportAdvisor([lint("x")]);
        expect(report.findings[0]?.origin).toBe("unknown");
        expect(formatLines(report)).toEqual([
            `FAIL  [no baseline, may be new] RLS Disabled in Public: ${lint("x").detail}`,
            "",
            "The advisor run before the push failed, so these findings could not be compared with it (see the migrate job).",
        ]);
    });
});

describe("formatAnnotations", () => {
    it("escapes the title and message for workflow commands", () => {
        const report = reportAdvisor(
            [{ ...lint("x", "A: b, c"), detail: "50%\nline", remediation: "" }],
            new Set()
        );
        expect(formatAnnotations(report)).toEqual([
            "::error title=Security Advisor%3A A%3A b%2C c (new in this release)::50%25%0Aline",
        ]);
    });
});

describe("formatSummary", () => {
    it("puts each finding in a table row, escaping pipes", () => {
        const summary = formatSummary(
            reportAdvisor([{ ...lint("x"), detail: "a | b" }], new Set(["x"]))
        );
        expect(summary).toContain(
            String.raw`| already in prod before this push | RLS Disabled in Public | a \| b |`
        );
    });

    it("says so when there are no findings", () => {
        expect(formatSummary(reportAdvisor([]))).toContain(
            "No ERROR-level findings."
        );
    });
});
