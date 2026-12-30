import { skipToken, useQuery } from "@tanstack/react-query";

import type { GitHubRepo } from "@/features/projects/model/types";

import { projectKeys } from "@/entities/project";
import { loadGuestDemoGitHubRepos, useIsGuest } from "@/features/guest-mode";
import { fetchUserRepos } from "@/features/projects/api/github-api";
import { GITHUB_STALE_TIME_MS } from "@/shared/api/stale-times";

/**
 * The viewer's GitHub repositories for the repo pickers. Guest Mode has no
 * GitHub token, so it lists the fake demo account's repositories instead.
 */
export function useGitHubRepos(
    accessToken: null | string | undefined,
    userId: null | string | undefined
) {
    const guest = useIsGuest();
    const readRepos =
        accessToken && userId ? () => fetchUserRepos(accessToken) : skipToken;

    return useQuery({
        queryFn: guest ? guestGitHubRepos : readRepos,
        queryKey: guest
            ? projectKeys.githubRepos("guest")
            : projectKeys.githubRepos(userId ?? ""),
        staleTime: GITHUB_STALE_TIME_MS,
    });
}

async function guestGitHubRepos(): Promise<GitHubRepo[]> {
    const repos = await loadGuestDemoGitHubRepos();
    return repos.map((repo) => {
        const [owner = "plotops-demo"] = repo.fullName.split("/");
        return {
            default_branch: repo.defaultBranch,
            description: repo.description,
            full_name: repo.fullName,
            html_url: repo.htmlUrl,
            id: repo.id,
            name: repo.name,
            owner: { avatar_url: "", login: owner },
            private: repo.isPrivate,
        };
    });
}
