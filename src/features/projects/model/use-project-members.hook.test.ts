import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { teamKeys } from "@/features/teams";

import { useProjectMembers } from "./use-project-members";

const mocks = vi.hoisted(() => ({
    fetchProject: vi.fn(),
    fetchTeamMembers: vi.fn(),
}));

vi.mock("@/features/projects/api/resolve-projects-provider", () => ({
    resolveProjectsProvider: () => ({ fetchProject: mocks.fetchProject }),
}));
vi.mock("@/features/teams/api/team-members-api", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    fetchTeamMembers: mocks.fetchTeamMembers,
}));
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => false,
}));

function member(userId: string) {
    return {
        created_at: "2026-12-01T00:00:00.000Z",
        profile: null,
        role: "member",
        team_id: "team-1",
        updated_at: "2026-12-01T00:00:00.000Z",
        user_id: userId,
    };
}

beforeEach(() => {
    mocks.fetchProject.mockReset();
    mocks.fetchTeamMembers.mockReset();
    mocks.fetchProject.mockResolvedValue({
        data: { id: "project-1", owner_id: "owner-1", team_id: "team-1" },
        error: null,
    });
});

describe("useProjectMembers", () => {
    it("lists the Project's Team members and follows a change Team settings makes", async () => {
        mocks.fetchTeamMembers.mockResolvedValue({
            data: [member("u1")],
            error: null,
        });
        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        const wrapper = ({ children }: { children: ReactNode }) =>
            createElement(
                QueryClientProvider,
                { client: queryClient },
                children
            );
        const { result } = renderHook(() => useProjectMembers("project-1"), {
            wrapper,
        });

        await waitFor(() => {
            expect(result.current.data?.map((row) => row.user_id)).toEqual([
                "u1",
            ]);
        });
        expect(mocks.fetchTeamMembers).toHaveBeenCalledWith("team-1");

        // Team settings remove u1 and add u2, then refresh its members key.
        mocks.fetchTeamMembers.mockResolvedValue({
            data: [member("u2")],
            error: null,
        });
        await queryClient.invalidateQueries({
            queryKey: teamKeys.members("team-1"),
        });

        await waitFor(() => {
            expect(result.current.data?.map((row) => row.user_id)).toEqual([
                "u2",
            ]);
        });
    });
});
