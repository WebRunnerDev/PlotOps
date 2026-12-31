import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
    getIdentityActionErrorKey,
    linkIdentityWithGitHub,
    signInWithGitHub,
} from "../api/auth-api";
import {
    type GitHubReconnectNeed,
    githubReconnectNeed,
} from "../lib/github-reconnect-need";
import { hasGitHubIdentity } from "../lib/resolve-github-profile-fields";
import { useAuth } from "./use-auth";

export type GitHubReconnect = {
    /** `undefined` while the GitHub token is there (see `githubReconnectNeed`). */
    need: GitHubReconnectNeed | undefined;
    /** True from the click until the browser leaves for GitHub. */
    pending: boolean;
    reconnect: () => Promise<void>;
    /** The token is on its way from the server; nothing to click yet. */
    restoring: boolean;
};

/**
 * The one GitHub reconnect flow behind every reconnect button: an account
 * without GitHub links it (back on `/settings`), one with GitHub signs in
 * again and comes back to the page it started on. A failure shows a toast.
 */
export function useGitHubReconnect(): GitHubReconnect {
    const { t } = useTranslation("auth");
    const { githubAccessToken, githubTokenRestoring, user } = useAuth();
    const [pending, setPending] = useState(false);
    const linked = user ? hasGitHubIdentity(user) : false;

    const reconnect = async () => {
        setPending(true);
        const { pathname, search } = globalThis.location;
        const { error } = linked
            ? await signInWithGitHub(`${pathname}${search}`)
            : await linkIdentityWithGitHub();
        // On success the browser is already on its way to GitHub.
        if (error) {
            setPending(false);
            toast.error(t(getIdentityActionErrorKey(error)));
        }
    };

    return {
        need: githubReconnectNeed(
            user,
            githubAccessToken,
            githubTokenRestoring
        ),
        pending,
        reconnect,
        restoring: githubTokenRestoring,
    };
}
