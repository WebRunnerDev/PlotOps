import type { TeamsProvider } from "@/features/teams/api/teams-provider";

import {
    fetchTeam,
    fetchTeamMembers,
    fetchTeamOwnerProfile,
} from "@/features/teams/api/team-members-api";
import {
    createTeam,
    deleteTeam,
    fetchTeams,
    updateTeam,
} from "@/features/teams/api/teams-api";

/** Real-account Teams adapter — delegates to existing Supabase APIs. */
export const supabaseTeamsProvider: TeamsProvider = {
    async createTeam(name) {
        const result = await createTeam(name);
        return {
            data: result.data,
            error: result.error ? new Error(result.error.message) : null,
        };
    },

    async deleteTeam(teamId) {
        const result = await deleteTeam(teamId);
        return {
            data: result.data,
            error: result.error ? new Error(result.error.message) : null,
        };
    },

    async fetchTeam(teamId) {
        const result = await fetchTeam(teamId);
        return {
            data: result.data,
            error: result.error ? new Error(result.error.message) : null,
        };
    },

    fetchTeamMembers,
    fetchTeamOwnerProfile,

    async fetchTeams() {
        const result = await fetchTeams();
        return {
            data: result.data,
            error: result.error ? new Error(result.error.message) : null,
        };
    },

    async updateTeam(teamId, name) {
        const result = await updateTeam(teamId, name);
        return {
            data: result.data,
            error: result.error ? new Error(result.error.message) : null,
        };
    },
};
