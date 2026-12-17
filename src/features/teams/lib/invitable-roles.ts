import {
    MEMBER_ROLES,
    type ProjectMemberRole,
} from "@/features/teams/model/access";
import {
    canInviteWithRole,
    type MemberActionActor,
} from "@/features/teams/model/member-actions";

/** The Roles this actor may give, in the order the selects list them. */
export function invitableRoles(
    actor: MemberActionActor | null
): ProjectMemberRole[] {
    if (!actor) return [];
    return MEMBER_ROLES.filter((role) => canInviteWithRole(actor, role));
}
