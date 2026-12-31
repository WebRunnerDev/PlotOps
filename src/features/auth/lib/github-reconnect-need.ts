import type { User } from "@supabase/supabase-js";

import { hasGitHubIdentity } from "./resolve-github-profile-fields";

/**
 * What a GitHub reconnect button offers: `connect` links GitHub to an
 * account without it (Google or email sign-in), `reconnect` signs in with
 * GitHub again to get a fresh token. `undefined` when the token is there, is being
 * restored from the server
 * or nobody is signed in.
 *
 * A token GitHub rejects is cleared at Auth boot (`auth-provider`), so a
 * missing token covers the expired one too.
 */
export type GitHubReconnectNeed = "connect" | "reconnect";

export function githubReconnectNeed(
    user: null | undefined | User,
    githubAccessToken: null | string,
    restoring = false
): GitHubReconnectNeed | undefined {
    if (!user) return undefined;
    if (!hasGitHubIdentity(user)) return "connect";
    return githubAccessToken || restoring ? undefined : "reconnect";
}
