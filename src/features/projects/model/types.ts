import type { ProjectRepositoryInput } from "@/entities/project";

/** Linking one more Repository; its `is_private` feeds the Project's (#360). */
export type ConnectProjectGithubPatch = ProjectRepositoryInput;

export type CreateProjectInput = {
    description: null | string;
    is_private: boolean;
    name: string;
    /** Linked in the same transaction (ADR 0035); `[]` for a name-only Project. */
    repositories: ProjectRepositoryInput[];
    slug: string;
    team_id: string;
};

export type GitHubRepo = {
    default_branch: string;
    description: null | string;
    full_name: string;
    html_url: string;
    id: number;
    name: string;
    owner: {
        avatar_url: string;
        login: string;
    };
    private: boolean;
};

/** Collaborator from `GET /repos/{owner}/{repo}/collaborators` (+ optional public email). */
export type RepoCollaborator = {
    avatarUrl: string;
    email: null | string;
    id: number;
    login: string;
};
