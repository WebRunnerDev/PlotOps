import {
    corsHeadersFor,
    type CorsPolicy,
    preflightResponse,
} from "../_shared/cors.ts";
import {
    jsonResponse,
    readBodyText,
    withErrorBoundary,
} from "../_shared/http.ts";

export const CSP_REPORT_MAX_BODY_BYTES = 64 * 1024;
/** Browsers batch reports; more than this in one POST is not a real page. */
const MAX_REPORTS = 20;
const MAX_FIELD_LENGTH = 300;

/**
 * First 40 characters (`'report-sample'`) of the inline script Cloudflare
 * injects for JavaScript detections. Bot Fight Mode keeps it on and CSP
 * blocks it on every page view; Cloudflare does not challenge visitors over
 * it (docs: "Enforcement against bots does not occur"), so it is not logged.
 */
export const CLOUDFLARE_JSD_SAMPLE = "(function(){function c(){var b=a.content";

export type CspReportDeps = {
    cors: CorsPolicy;
    log?: (line: string) => void;
};

export type CspViolation = {
    blocked: string;
    directive: string;
    disposition: string;
    document: string;
    line: null | number;
    sample: null | string;
    source: null | string;
};

/**
 * `POST` from the browser's Reporting API (`report-to`,
 * `application/reports+json`) or legacy `report-uri`
 * (`application/csp-report`). Each violation becomes one JSON log line
 * (Dashboard → Edge Functions → csp-report → Logs); nothing is stored.
 * No JWT: browsers send reports without credentials.
 */
export function createCspReportHandler(
    deps: CspReportDeps
): (request: Request) => Promise<Response> {
    const log = deps.log ?? ((line: string) => console.warn(line));

    return withErrorBoundary(async (request) => {
        const corsHeaders = corsHeadersFor(
            request.headers.get("Origin"),
            deps.cors
        );

        if (request.method === "OPTIONS") {
            return preflightResponse(request, deps.cors);
        }
        if (request.method !== "POST") {
            return jsonResponse(
                { error: "method_not_allowed" },
                405,
                corsHeaders
            );
        }

        const body = await readBodyText(request, CSP_REPORT_MAX_BODY_BYTES);
        if (!body.ok) {
            return jsonResponse(
                { error: body.error },
                body.status,
                corsHeaders
            );
        }

        let raw: unknown;
        try {
            raw = JSON.parse(body.text);
        } catch {
            return jsonResponse({ error: "invalid_json" }, 400, corsHeaders);
        }

        const violations = normalizeCspReports(raw);
        if (violations.length === 0) {
            return jsonResponse({ error: "invalid_body" }, 400, corsHeaders);
        }

        for (const violation of violations) {
            if (isCloudflareInjectedScript(violation)) continue;
            log(JSON.stringify({ reason: "csp_violation", ...violation }));
        }
        return new Response(null, { headers: corsHeaders, status: 204 });
    });
}

export function isCloudflareInjectedScript(violation: CspViolation): boolean {
    return (
        violation.directive.startsWith("script-src") &&
        violation.blocked === "inline" &&
        (violation.sample?.startsWith(CLOUDFLARE_JSD_SAMPLE) ?? false)
    );
}

/** Both report formats → violations; anything unrecognised is dropped. */
export function normalizeCspReports(raw: unknown): CspViolation[] {
    if (Array.isArray(raw)) {
        return raw.slice(0, MAX_REPORTS).flatMap((report: unknown) => {
            const record = asRecord(report);
            if (record?.type !== "csp-violation") return [];
            const body = asRecord(record.body);
            if (!body) return [];
            const violation = toViolation({
                blocked: body.blockedURL,
                directive: body.effectiveDirective,
                disposition: body.disposition,
                document: body.documentURL,
                line: body.lineNumber,
                sample: body.sample,
                source: body.sourceFile,
            });
            return violation ? [violation] : [];
        });
    }

    const legacy = asRecord(asRecord(raw)?.["csp-report"]);
    if (!legacy) return [];
    const violation = toViolation({
        blocked: legacy["blocked-uri"],
        directive:
            legacy["effective-directive"] ?? legacy["violated-directive"],
        disposition: legacy.disposition,
        document: legacy["document-uri"],
        line: legacy["line-number"],
        sample: legacy["script-sample"],
        source: legacy["source-file"],
    });
    return violation ? [violation] : [];
}

function asRecord(value: unknown): null | Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function text(value: unknown): null | string {
    if (typeof value !== "string" || value.length === 0) return null;
    return value.slice(0, MAX_FIELD_LENGTH);
}

function toViolation(fields: Record<keyof CspViolation, unknown>) {
    const directive = text(fields.directive);
    if (!directive) return null;
    const line = fields.line;
    return {
        blocked: withoutQuery(text(fields.blocked)) ?? "",
        directive,
        disposition: text(fields.disposition) ?? "enforce",
        document: withoutQuery(text(fields.document)) ?? "",
        line: typeof line === "number" && Number.isFinite(line) ? line : null,
        sample: text(fields.sample),
        source: withoutQuery(text(fields.source)),
    } satisfies CspViolation;
}

/** URLs lose query and fragment — they may carry tokens (invite links, OAuth). */
function withoutQuery(value: null | string): null | string {
    if (!value) return value;
    try {
        const url = new URL(value);
        return `${url.origin}${url.pathname}`;
    } catch {
        // `inline`, `eval`, `data`, `blob` and similar keywords.
        return value;
    }
}
