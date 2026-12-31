import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/features/auth";
import { GitHubReconnectButton } from "@/features/auth/ui";
import {
    CiCdMissingTokenError,
    CiCdUnauthorizedError,
} from "@/features/ci-cd/api/github-actions-builds";
import { isGuest } from "@/features/guest-mode";
import { resolveProjectConnectHash } from "@/features/projects";
import { Alert, AlertDescription } from "@/shared/shadcn/ui/alert";
import { Button } from "@/shared/shadcn/ui/button";

type CiCdAlertsProperties = {
    buildsError: Error | null;
    canFetchBuilds: boolean;
    /** Repositories whose runs failed to load while the others did. */
    failedRepositoryNames: string[];
    hasRepositories: boolean;
    projectId: string;
};

/** What keeps the runs from loading: no Repository, no GitHub token, an error. */
export function CiCdAlerts({
    buildsError,
    canFetchBuilds,
    failedRepositoryNames,
    hasRepositories,
    projectId,
}: CiCdAlertsProperties) {
    const { t } = useTranslation("board");
    const guest = isGuest();
    const { githubTokenRestoring } = useAuth();
    const needsGitHubToken =
        hasRepositories && !canFetchBuilds && !githubTokenRestoring;
    const tokenError =
        !guest &&
        (buildsError instanceof CiCdMissingTokenError ||
            buildsError instanceof CiCdUnauthorizedError);

    return (
        <>
            {hasRepositories ? undefined : (
                <Alert className="relative motion-reveal [animation-delay:80ms]">
                    <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0">{t("cicd.connectRepo")}</span>
                        <Button
                            className="shrink-0 self-start sm:self-auto"
                            nativeButton={false}
                            render={
                                <Link
                                    hash={resolveProjectConnectHash()}
                                    params={{ projectId }}
                                    to="/projects/$projectId/settings"
                                />
                            }
                            size="sm"
                            variant="outline"
                        >
                            {t("cicd.connectRepoAction")}
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            {hasRepositories && (needsGitHubToken || tokenError) ? (
                <Alert className="relative motion-reveal [animation-delay:80ms]">
                    <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0">{t("cicd.needsToken")}</span>
                        <GitHubReconnectButton
                            className="shrink-0 self-start sm:self-auto"
                            size="sm"
                        />
                    </AlertDescription>
                </Alert>
            ) : undefined}

            {canFetchBuilds && buildsError && !tokenError ? (
                <Alert
                    className="relative motion-reveal [animation-delay:80ms]"
                    variant="destructive"
                >
                    <AlertDescription>{t("cicd.loadFailed")}</AlertDescription>
                </Alert>
            ) : undefined}

            {canFetchBuilds &&
            !buildsError &&
            failedRepositoryNames.length > 0 ? (
                <Alert
                    className="relative motion-reveal [animation-delay:80ms]"
                    variant="destructive"
                >
                    <AlertDescription>
                        {t("cicd.repoLoadFailed", {
                            repositories: failedRepositoryNames.join(", "),
                        })}
                    </AlertDescription>
                </Alert>
            ) : undefined}
        </>
    );
}
