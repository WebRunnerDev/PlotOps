import { FunctionsHttpError } from "@supabase/supabase-js";

import type {
    GitHubTokenAnswer,
    GitHubTokenServer,
} from "@/features/auth/model/github-token";

import { supabase } from "@/shared/api/supabase";

type GetBody = {
    accessToken?: unknown;
    expiresIn?: unknown;
    userId?: unknown;
};

const FUNCTION_NAME = "github-token-refresh";

/** Errors that asking again will not change: the user has to reconnect. */
const FINAL_ERRORS = new Set([
    "github_account_mismatch",
    "github_not_linked",
    "no_stored_token",
    "not_configured",
    "refresh_rejected",
    "stored_token_unreadable",
]);

/**
 * The GitHub App token pair on the server, through the `github-token-refresh`
 * Edge Function (ADR 0044). Neither call throws: a failure is `unavailable`
 * when it may pass, `none` / `refused` when it will not.
 */
export const githubTokenServer: GitHubTokenServer = {
    async get(refusedToken): Promise<GitHubTokenAnswer> {
        const { data, error } = await supabase.functions.invoke<GetBody>(
            FUNCTION_NAME,
            { body: { action: "get", refusedToken } }
        );
        if (error) {
            return {
                status: (await isFinalError(error)) ? "none" : "unavailable",
            };
        }
        if (
            typeof data?.accessToken !== "string" ||
            typeof data.expiresIn !== "number" ||
            typeof data.userId !== "string"
        ) {
            return { status: "unavailable" };
        }
        return {
            accessToken: data.accessToken,
            expiresInSec: data.expiresIn,
            ownerUserId: data.userId,
            status: "ok",
        };
    },
    async save({ accessToken, expiresInSec, refreshToken }) {
        const { error } = await supabase.functions.invoke(FUNCTION_NAME, {
            body: {
                accessToken,
                action: "save",
                expiresIn: expiresInSec,
                refreshToken,
            },
        });
        if (!error) return "saved";
        return (await isFinalError(error)) ? "refused" : "unavailable";
    },
};

async function isFinalError(error: unknown): Promise<boolean> {
    if (!(error instanceof FunctionsHttpError)) return false;
    try {
        const body: unknown = await (error.context as Response).json();
        const code = (body as null | { error?: unknown })?.error;
        return typeof code === "string" && FINAL_ERRORS.has(code);
    } catch {
        return false;
    }
}
