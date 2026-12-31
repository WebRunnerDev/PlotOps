import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

import { projectKeys } from "@/entities/project";
import { isGitHubAppUserToken } from "@/features/auth";
import { useGithubAppInstallUrl } from "@/features/projects/model/use-github-app-status";

/**
 * Says why a repository picker may miss a repository, with the way to add it.
 * Only for a GitHub App token: an OAuth App token lists every repository, so
 * there the hint would be wrong. Without the link the text still explains.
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
    if (!limitedToApp) return null;

    return (
        <p className="text-ui text-muted-foreground">
            {t("settings.repository.appPickerHint")}{" "}
            {installUrl ? (
                <a
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                    href={installUrl}
                    onClick={() => {
                        // Coming back from GitHub focuses the tab, which
                        // refetches stale queries: the new ones show up.
                        void queryClient.invalidateQueries({
                            queryKey: projectKeys.githubRepos(userId ?? ""),
                            refetchType: "none",
                        });
                    }}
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
