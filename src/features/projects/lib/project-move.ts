import { formatProfileDisplayName } from "@/features/auth";
import { TEAM_PROJECTS_CAP } from "@/features/projects/model/limits";

/**
 * Why a Project cannot move into a Team — the same two rules
 * `move_project_to_team` enforces (TASK-341): the Project cap (ADR 0032) and
 * one Repository per GitHub repository per Team (ADR 0035).
 */
export type ProjectMoveBlock =
    { kind: "repositoryTaken"; repositories: string[] } | { kind: "teamFull" };

/**
 * Why `move_project_to_team` refused, read from its hint: one of the two
 * rules, the caller is no longer the Owner of the Project's Team
 * (`sourceOwnerLost`), or no longer the Owner or an Admin of the target Team
 * (`targetAdminLost`). Null for any other error.
 */
export type ProjectMoveRefusal =
    "sourceOwnerLost" | "targetAdminLost" | ProjectMoveBlock["kind"];

/** A Team the Project may move to (`list_project_move_targets`). */
export type ProjectMoveTarget = {
    /** People of the Project's Team who are not in this one. */
    leavingUserIds: string[];
    /** The slug the Project takes there: its own, or `<slug>-2`, … when taken. */
    newSlug: string;
    projectCount: number;
    /** GitHub repositories of the Project this Team already links elsewhere. */
    takenRepositories: string[];
    teamId: string;
    teamName: string;
};

type MemberWithProfile = {
    profile: null | {
        first_name?: null | string;
        last_name?: null | string;
        username?: null | string;
    };
    user_id: string;
};

/** Display names of the people who lose access, sorted; `fallback` when unnamed. */
export function leavingPeopleNames(
    leavingUserIds: readonly string[],
    members: readonly MemberWithProfile[],
    fallback: string
): string[] {
    return leavingUserIds
        .map((userId) => {
            const profile = members.find(
                (member) => member.user_id === userId
            )?.profile;
            return (profile && formatProfileDisplayName(profile)) || fallback;
        })
        .toSorted((a, b) => a.localeCompare(b));
}

/**
 * The Project's new slug in `target`, or null when it keeps `slug`. The slug
 * is the Project's address (`/projects/<slug>`), so a change breaks old links.
 */
export function movedProjectSlug(
    slug: string,
    target: ProjectMoveTarget
): null | string {
    return target.newSlug === slug ? null : target.newSlug;
}

/** What refuses a move into `target`, or null. A full Team is named first. */
export function projectMoveBlock(
    target: ProjectMoveTarget
): null | ProjectMoveBlock {
    if (target.projectCount >= TEAM_PROJECTS_CAP) {
        return { kind: "teamFull" };
    }
    if (target.takenRepositories.length > 0) {
        return {
            kind: "repositoryTaken",
            repositories: target.takenRepositories,
        };
    }
    return null;
}

/** The refusal a failed `move_project_to_team` call reports, or null. */
export function projectMoveRefusal(error: unknown): null | ProjectMoveRefusal {
    const hint =
        typeof error === "object" && error !== null && "hint" in error
            ? (error as { hint?: unknown }).hint
            : undefined;
    if (hint === "team_projects_cap") return "teamFull";
    if (hint === "project_move_repository_taken") return "repositoryTaken";
    if (hint === "project_move_source_owner") return "sourceOwnerLost";
    if (hint === "project_move_target_admin") return "targetAdminLost";
    return null;
}
