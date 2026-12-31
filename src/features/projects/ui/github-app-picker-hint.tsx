import { focusManager, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { projectKeys } from "@/entities/project";
import { isGitHubAppUserToken } from "@/features/auth";
import { useGithubAppInstallUrl } from "@/features/projects/model/use-github-app-status";

/**
 * Says why a repository picker may miss a repository, with the way to add it.
 * Only for a GitHub App token: an OAuth App token lists every repository, so
 * there the hint would be wrong. Without the link the text still explains.
 *
 * Once the link was opened, every return to the tab reloads the list while
 * the picker is open: nothing tells the page when the installation is done.
 */
export function GithubAppPickerHint({
    accessToken,
    userId,
}: {
    accessToken: null | string;
    userId: null | string | undefined;
}) {
    const { t } = useTranslation("board");
    const queryClient = useQueryClient();
    const limitedToApp = isGitHubAppUserToken(accessToken);
    const { data: installUrl } = useGithubAppInstallUrl(limitedToApp);
    const [linkOpened, setLinkOpened] = useState(false);

    useEffect(() => {
        if (!linkOpened) return;
        return focusManager.subscribe((focused) => {
            if (!focused) return;
            void queryClient.invalidateQueries(
                { queryKey: projectKeys.githubRepos(userId ?? "") },
                // TanStack Query may already be reloading a stale list.
                { cancelRefetch: false }
            );
        });
    }, [linkOpened, queryClient, userId]);

    if (!limitedToApp) return null;

    return (
        <p className="text-ui text-muted-foreground">
            {t("settings.repository.appPickerHint")}{" "}
            {installUrl ? (
                <a
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                    href={installUrl}
                    // The middle and right buttons fire no `click`.
                    onAuxClick={() => setLinkOpened(true)}
                    onClick={() => setLinkOpened(true)}
                    rel="noreferrer"
                    target="_blank"
                >
                    {t("settings.repository.appInstall")}
                    <ExternalLink aria-hidden className="size-3" />
                </a>
            ) : undefined}
        </p>
    );
}
