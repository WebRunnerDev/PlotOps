import { FunctionsHttpError } from "@supabase/supabase-js";

import type { GitHubTokenRefreshResult } from "@/features/auth/model/github-token";

import { supabase } from "@/shared/api/supabase";

type RefreshBody = {
    accessToken?: unknown;
    expiresIn?: unknown;
    refreshToken?: unknown;
};

/** Function errors after which this refresh token will never work again. */
const REJECTED_ERRORS = new Set([
    "github_account_mismatch",
    "github_not_linked",
    "refresh_rejected",
]);

/**
 * Trades a GitHub App refresh token for a new token pair through the
 * `github-token-refresh` Edge Function, which holds the App's client secret
 * (TASK-180). `rejected` means GitHub or the function refused the refresh
 * token for good; `unavailable` means trying again later may work.
 */
export async function refreshGitHubTokenPair(
    refreshToken: string
): Promise<GitHubTokenRefreshResult> {
    const { data, error } = await supabase.functions.invoke<RefreshBody>(
        "github-token-refresh",
        { body: { refreshToken } }
    );
    if (error) {
        const code = await readErrorCode(error);
        return {
            status:
                code && REJECTED_ERRORS.has(code) ? "rejected" : "unavailable",
        };
    }
    if (
        typeof data?.accessToken !== "string" ||
        typeof data.refreshToken !== "string" ||
        typeof data.expiresIn !== "number"
    ) {
        return { status: "unavailable" };
    }
    return {
        accessToken: data.accessToken,
        expiresInSec: data.expiresIn,
        refreshToken: data.refreshToken,
        status: "refreshed",
    };
}

async function readErrorCode(error: unknown): Promise<null | string> {
    if (!(error instanceof FunctionsHttpError)) return null;
    try {
        const body: unknown = await (error.context as Response).json();
        const code = (body as null | { error?: unknown })?.error;
        return typeof code === "string" ? code : null;
    } catch {
        return null;
    }
}
