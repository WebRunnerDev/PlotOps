import type { z } from "zod";

/** How many schema issues the error message lists; the rest are counted. */
const LISTED_ISSUES = 3;

/**
 * A GitHub answer that succeeded but does not have the shape the app reads:
 * a body that is not JSON, or a field missing or of another type. The message
 * names the API path and the fields, never the token or the payload's values.
 * The UI shows it as any other GitHub failure (the generic "failed" copy).
 */
export class GitHubUnexpectedResponseError extends Error {
    readonly path: string;

    constructor(path: string, problem: string) {
        super(
            `GitHub API returned an unexpected response for ${path}: ${problem}`
        );
        this.name = "GitHubUnexpectedResponseError";
        this.path = path;
    }
}

/**
 * The body of a successful GitHub response, checked against `schema`. A 204
 * has no body, so it is checked as `undefined`: only a schema that allows
 * that (`z.undefined()`) accepts it.
 */
export async function readGitHubResponse<Schema extends z.ZodType>(
    response: Response,
    path: string,
    schema: Schema
): Promise<z.output<Schema>> {
    let payload: unknown;
    if (response.status !== 204) {
        try {
            payload = await response.json();
        } catch (error) {
            // Only a parse failure is GitHub's answer; an abort or a dropped
            // connection is the request's, and keeps its own error.
            if (!(error instanceof SyntaxError)) throw error;
            throw new GitHubUnexpectedResponseError(path, "body is not JSON");
        }
    }

    const parsed = schema.safeParse(payload);
    if (parsed.success) return parsed.data;

    throw new GitHubUnexpectedResponseError(path, describeIssues(parsed.error));
}

/** `field.path: zod's message` per issue; zod's messages hold no input values. */
function describeIssues(error: z.ZodError): string {
    const listed = error.issues
        .slice(0, LISTED_ISSUES)
        .map(
            (issue) =>
                `${issue.path.map(String).join(".") || "body"}: ${issue.message}`
        );
    const more = error.issues.length - listed.length;
    if (more > 0) listed.push(`and ${more} more`);
    return listed.join("; ");
}
