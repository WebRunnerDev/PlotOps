export type ProjectAccessRole = "owner" | ProjectMemberRole;

export type ProjectCapabilities = {
    canCreateProject: boolean;
    canCreateTasks: boolean;
    canDeleteProject: boolean;
    canDeleteTasks: boolean;
    canDeleteTeam: boolean;
    /** Manager+ — Fibonacci story points / estimates (wave 3.3). */
    canEditEstimate: boolean;
    canEditTasks: boolean;
    canGrantAdmin: boolean;
    canManageBoard: boolean;
    canManageMembers: boolean;
    canManageSettings: boolean;
    /** Owner/Admin/Manager/Contributor — add/remove other Members' Watches (ADR 0029). */
    canManageWatchers: boolean;
    canView: boolean;
    role: null | ProjectAccessRole;
};

export type ProjectMemberRole = "admin" | "contributor" | "manager" | "viewer";

export function capabilitiesForRole(
    role: null | ProjectAccessRole
): ProjectCapabilities {
    const isOwner = role === "owner";
    const isAdmin = role === "admin";
    const isManager = role === "manager";
    const isContributor = role === "contributor";
    const isViewer = role === "viewer";

    const canManageBoard = isOwner || isAdmin || isManager;
    const canEditTasks = canManageBoard || isContributor;
    const canManageMembers = isOwner || isAdmin;

    return {
        canCreateProject: canManageMembers,
        canCreateTasks: canManageBoard,
        canDeleteProject: isOwner,
        canDeleteTasks: canManageBoard,
        canDeleteTeam: isOwner,
        canEditEstimate: canManageBoard,
        canEditTasks,
        canGrantAdmin: isOwner,
        canManageBoard,
        canManageMembers,
        canManageSettings: canManageMembers,
        canManageWatchers: canEditTasks,
        canView: isOwner || isAdmin || isManager || isContributor || isViewer,
        role,
    };
}

export const MEMBER_ROLES: ProjectMemberRole[] = [
    "admin",
    "manager",
    "contributor",
    "viewer",
];
