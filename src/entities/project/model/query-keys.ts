export const projectKeys = {
    all: ["projects"] as const,
    detail: (projectId: string) =>
        [...projectKeys.details(), projectId] as const,
    /** Every Project's detail query, with the queries nested under it. */
    details: () => [...projectKeys.all, "detail"] as const,
    /** Install link of the GitHub App, the same for everybody. */
    githubAppInstallUrl: () => ["github", "app-install-url"] as const,
    githubAppStatus: (projectId: string) =>
        [...projectKeys.detail(projectId), "github-app-status"] as const,
    /** Collaborators of one GitHub repository (invite suggestions). */
    githubCollaborators: (owner: string, repo: string) =>
        ["github", "collaborators", owner, repo] as const,
    githubRepos: (userId: string) =>
        ["projects", "github-repos", userId] as const,
    /** The GitHub account behind the viewer's token. */
    githubUser: () => ["github", "authenticated-user"] as const,
    list: () => [...projectKeys.all, "list"] as const,
    listByTeam: (teamId: string) =>
        [...projectKeys.all, "list", "team", teamId] as const,
    /** Teams the Project may move to (`list_project_move_targets`). */
    moveTargets: (projectId: string) =>
        [...projectKeys.detail(projectId), "move-targets"] as const,
    repositoryGitLinkCount: (repositoryId: string) =>
        [...projectKeys.all, "repository-git-links", repositoryId] as const,
};
