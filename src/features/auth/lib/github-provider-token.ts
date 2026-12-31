/** GitHub OAuth access tokens use these prefixes (classic + fine-grained). */
const GITHUB_PROVIDER_TOKEN_PREFIX = /^(gh[opurs]_|github_pat_)/;

/**
 * GitHub `provider_token` only — Google (and other) OAuth sessions also carry
 * `provider_token`, which must never be stored as a GitHub API token.
 *
 * Supabase keeps the first signup provider in `app_metadata.provider`. When a
 * user signs up with Google and later signs in with GitHub (linked by email),
 * `provider` stays `"google"` but the session `provider_token` is GitHub's.
 */
export function githubProviderTokenFromSession(
    session: null | {
        provider_token?: null | string;
        user?: {
            app_metadata?: { provider?: string; providers?: string[] };
        };
    }
): null | string {
    const token = session?.provider_token;
    if (!token) return null;

    const appMetadata = session.user?.app_metadata;
    if (appMetadata?.provider === "github") return token;

    const providers = appMetadata?.providers;
    if (
        providers?.includes("github") &&
        GITHUB_PROVIDER_TOKEN_PREFIX.test(token)
    ) {
        return token;
    }

    return null;
}

/**
 * A user token of the GitHub App. It reaches only repositories where the App
 * is installed, while an OAuth App token reaches every one of the user's.
 */
export function isGitHubAppUserToken(token: null | string): boolean {
    return token?.startsWith("ghu_") ?? false;
}

/** GitHub App refresh tokens; an OAuth App issues none. */
const GITHUB_REFRESH_TOKEN_PREFIX = /^ghr_/;

/**
 * The session's GitHub App refresh token (TASK-180), only alongside a GitHub
 * `provider_token` — Google sessions may carry a refresh token of their own.
 */
export function githubProviderRefreshTokenFromSession(
    session: null | {
        provider_refresh_token?: null | string;
        provider_token?: null | string;
        user?: {
            app_metadata?: { provider?: string; providers?: string[] };
        };
    }
): null | string {
    if (!githubProviderTokenFromSession(session)) return null;
    const refreshToken = session?.provider_refresh_token;
    return refreshToken && GITHUB_REFRESH_TOKEN_PREFIX.test(refreshToken)
        ? refreshToken
        : null;
}
