import { useQuery } from "@tanstack/react-query";

import { projectKeys } from "@/entities/project";
import {
    fetchGithubAppInstallUrl,
    fetchGithubAppStatus,
} from "@/features/projects/api/github-app-status-api";
import { GITHUB_STALE_TIME_MS } from "@/shared/api/stale-times";

/** The App's install link for the repository pickers; it does not change. */
export function useGithubAppInstallUrl(enabled: boolean) {
    return useQuery({
        enabled,
        queryFn: fetchGithubAppInstallUrl,
        queryKey: projectKeys.githubAppInstallUrl(),
        retry: 1,
        staleTime: Number.POSITIVE_INFINITY,
    });
}

/**
 * GitHub App installation per Repository. Off in Guest Mode and for Projects
 * without Repositories; a failure is reported as an error and never retried
 * in a loop — the settings page keeps working without it.
 */
export function useGithubAppStatus(projectId: string, enabled: boolean) {
    return useQuery({
        enabled: enabled && Boolean(projectId),
        queryFn: () => fetchGithubAppStatus(projectId),
        queryKey: projectKeys.githubAppStatus(projectId),
        retry: 1,
        staleTime: GITHUB_STALE_TIME_MS,
    });
}
