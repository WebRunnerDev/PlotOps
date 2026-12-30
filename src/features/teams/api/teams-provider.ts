import type { TeamRow } from "@/entities/team";
import type {
    ProfileSnippet,
    TeamMemberRow,
} from "@/features/teams/api/team-members-api";

/**
 * Narrow Teams data seam for Guest vs Supabase resolution.
 * Teams and the people in them; invites and membership writes, which a Guest
 * cannot make, stay on their own APIs.
 */
export type TeamsProvider = {
    createTeam(name: string): Promise<{
        data: null | TeamRow;
        error: Error | null;
    }>;
    deleteTeam(teamId: string): Promise<{
        data: null | { id: string };
        error: Error | null;
    }>;
    fetchTeam(teamId: string): Promise<{
        data: null | TeamRow;
        error: Error | null;
    }>;
    /** Members other than the Owner. */
    fetchTeamMembers(teamId: string): Promise<{
        data: null | TeamMemberRow[];
        error: Error | null;
    }>;
    fetchTeamOwnerProfile(ownerId: string): Promise<{
        data: null | ProfileSnippet;
        error: Error | null;
    }>;
    fetchTeams(): Promise<{
        data: null | TeamRow[];
        error: Error | null;
    }>;
    updateTeam(
        teamId: string,
        name: string
    ): Promise<{
        data: null | TeamRow;
        error: Error | null;
    }>;
};
