/**
 * Release step: reports the ERROR-level Security Advisor findings on prod
 * after `supabase db push`, and tells the ones this release added from the
 * ones prod already had before the push (a Dashboard edit, or a lint rule
 * Supabase added since). Reads the CLI's JSON from stdin; the baseline is the
 * list of `cache_key`s the `migrate` job recorded before the push.
 *
 *   supabase db advisors --linked --type security --level error \
 *     | ADVISOR_BASELINE='["rls_disabled_in_public_public_x"]' node scripts/advisor-report.ts
 *
 * An empty or unset `ADVISOR_BASELINE` means the baseline run failed: every
 * finding is then reported as "not known whether new". Exits 1 when there is
 * any finding. The `security-advisor` job that runs this does not hold back
 * the deploy: the schema is already in prod by then, and the PR gate ran the
 * same advisor on the migrations before merge (supabase-migrate-check).
 */
import { appendFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export type AdvisorFinding = AdvisorLint & { origin: FindingOrigin };

/** The fields of a lint from `supabase db advisors` this report reads. */
export type AdvisorLint = {
    cache_key: string;
    detail: string;
    name: string;
    remediation: string;
    title: string;
};

export type AdvisorReport = {
    findings: AdvisorFinding[];
    ok: boolean;
};

/** `new`: not there before the push. `unknown`: no baseline to compare with. */
export type FindingOrigin = "before" | "new" | "unknown";

/** The `cache_key` list the migrate job recorded; `undefined` when it has none. */
export function parseBaseline(raw?: string): Set<string> | undefined {
    if (raw === undefined || raw.trim() === "") return undefined;
    const parsed = JSON.parse(raw) as unknown;
    if (
        !Array.isArray(parsed) ||
        !parsed.every((key) => typeof key === "string")
    ) {
        throw new TypeError(
            "ADVISOR_BASELINE must be a JSON array of strings."
        );
    }
    return new Set(parsed);
}

/**
 * Lints from the CLI's stdout: a JSON array, or nothing at all when there
 * are no findings (the CLI then prints "No issues found" to stderr).
 */
export function parseLints(raw: string): AdvisorLint[] {
    if (raw.trim() === "") return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
        throw new TypeError(
            "Expected a JSON array from `supabase db advisors`."
        );
    }
    return parsed.map((entry) => {
        const record = (entry ?? {}) as Record<string, unknown>;
        const text = (key: string) =>
            typeof record[key] === "string" ? record[key] : "";
        return {
            cache_key: text("cache_key"),
            detail: text("detail"),
            name: text("name"),
            remediation: text("remediation"),
            title: text("title"),
        };
    });
}

export function reportAdvisor(
    lints: AdvisorLint[],
    baseline?: Set<string>
): AdvisorReport {
    const findings = lints.map((lint) => {
        let origin: FindingOrigin = "unknown";
        if (baseline) origin = baseline.has(lint.cache_key) ? "before" : "new";
        return { ...lint, origin };
    });
    return { findings, ok: findings.length === 0 };
}

const ORIGIN_LABEL: Record<FindingOrigin, string> = {
    before: "already in prod before this push",
    new: "new in this release",
    unknown: "no baseline, may be new",
};

/** GitHub annotations (`::error …::`), one per finding. */
export function formatAnnotations(report: AdvisorReport): string[] {
    return report.findings.map(
        (finding) =>
            `::error title=${escapeProperty(`Security Advisor: ${finding.title} (${ORIGIN_LABEL[finding.origin]})`)}::${escapeData(`${finding.detail} ${finding.remediation}`.trim())}`
    );
}

export function formatLines(report: AdvisorReport): string[] {
    if (report.ok) return ["ok    No ERROR-level Security Advisor findings."];
    const lines = report.findings.map(
        (finding) =>
            `FAIL  [${ORIGIN_LABEL[finding.origin]}] ${finding.title}: ${finding.detail}`
    );
    const added = report.findings.filter((f) => f.origin === "new").length;
    const before = report.findings.filter((f) => f.origin === "before").length;
    lines.push("");
    if (added > 0) {
        lines.push(
            `${added} finding(s) came with this release's migrations: fix them with a new migration.`
        );
    }
    if (before > 0) {
        lines.push(
            `${before} finding(s) were in prod before the push: a Dashboard edit or a new Supabase lint rule. Fix them with a migration, so the PR gate sees the fix.`
        );
    }
    if (added + before < report.findings.length) {
        lines.push(
            "The advisor run before the push failed, so these findings could not be compared with it (see the migrate job)."
        );
    }
    return lines;
}

/** Markdown for the job summary. */
export function formatSummary(report: AdvisorReport): string {
    if (report.ok) {
        return "### Security Advisor (prod)\n\nNo ERROR-level findings.\n";
    }
    const rows = report.findings.map(
        (finding) =>
            `| ${cell(ORIGIN_LABEL[finding.origin])} | ${cell(finding.title)} | ${cell(finding.detail)} | ${cell(finding.remediation)} |`
    );
    return [
        "### Security Advisor (prod)",
        "",
        "| When | Finding | Detail | Fix |",
        "| --- | --- | --- | --- |",
        ...rows,
        "",
    ].join("\n");
}

function cell(text: string): string {
    return text.replaceAll("|", String.raw`\|`).replaceAll(/\r?\n/g, " ");
}

function escapeData(text: string): string {
    return text
        .replaceAll("%", "%25")
        .replaceAll("\r", "%0D")
        .replaceAll("\n", "%0A");
}

function escapeProperty(text: string): string {
    return escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

async function main() {
    let raw = "";
    for await (const chunk of process.stdin) raw += String(chunk);
    const report = reportAdvisor(
        parseLints(raw),
        parseBaseline(process.env.ADVISOR_BASELINE)
    );
    for (const line of formatLines(report)) console.log(line);
    if (process.env.GITHUB_ACTIONS === "true") {
        for (const line of formatAnnotations(report)) console.log(line);
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, formatSummary(report));
    }
    if (!report.ok) process.exitCode = 1;
}

if (
    process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        await main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
