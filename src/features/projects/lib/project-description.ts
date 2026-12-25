/**
 * A Project's description mirrors its GitHub repositories' (BUG-364): the
 * first repository, in order, whose description is not blank supplies it.
 */
export function firstRepoDescription(
    repos: readonly { description: null | string }[]
): null | string {
    for (const repo of repos) {
        const description = repo.description?.trim();
        if (description) return description;
    }
    return null;
}

/**
 * What a Project card shows: the Project's own description, else that of its
 * first linked repository that has one on GitHub (`githubRepos`, the viewer's
 * repository list). Covers Projects created before their description was
 * taken from several repositories or from one linked later.
 */
export function projectCardDescription(
    project: {
        description: null | string;
        repositories: readonly { github_repo_id: number }[];
    },
    githubRepos: readonly { description: null | string; id: number }[]
): null | string {
    const own = project.description?.trim();
    if (own) return own;
    const byId = new Map(githubRepos.map((repo) => [repo.id, repo]));
    return firstRepoDescription(
        project.repositories.flatMap((repository) => {
            const repo = byId.get(repository.github_repo_id);
            return repo ? [repo] : [];
        })
    );
}
