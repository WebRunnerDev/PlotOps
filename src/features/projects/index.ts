export { resolveProjectByReference } from "./lib/resolve-project-reference";
export { buildGithubTreeUrl } from "./model/github-project-links";
export {
    githubPanelNeedsRepo,
    projectHasGithubRepo,
    resolveProjectConnectHash,
} from "./model/project-github-gate";
export { useProjectAccess } from "./model/use-project-access";
export { useProjectMembers } from "./model/use-project-members";
export { useProjectPeople } from "./model/use-project-people";
export type { ProjectPerson } from "./model/use-project-people";
export {
    useProject,
    useProjects,
    useProjectsByTeam,
    useRefreshTeamProjects,
} from "./model/use-projects";
