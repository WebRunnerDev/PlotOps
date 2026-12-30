import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { projectKeys } from "@/entities/project";

import { invalidateTeamProjects } from "./invalidate-team-projects";

function seeded() {
    const queryClient = new QueryClient();
    queryClient.setQueryData(projectKeys.detail("p1"), {
        id: "p1",
        team_id: "team-1",
    });
    queryClient.setQueryData(projectKeys.detail("p2"), {
        id: "p2",
        team_id: "team-2",
    });
    queryClient.setQueryData(projectKeys.listByTeam("team-1"), []);
    queryClient.setQueryData(projectKeys.listByTeam("team-2"), []);
    queryClient.setQueryData(projectKeys.list(), []);
    queryClient.setQueryData(projectKeys.moveTargets("p1"), []);
    return queryClient;
}

function stale(queryClient: QueryClient, queryKey: readonly unknown[]) {
    return queryClient.getQueryState(queryKey)?.isInvalidated ?? false;
}

describe("invalidateTeamProjects", () => {
    it.each([
        ["the Team's Project", projectKeys.detail("p1")],
        ["the Team's Project list", projectKeys.listByTeam("team-1")],
        ["the viewer's Project list", projectKeys.list()],
    ])("marks %s stale", async (_name, queryKey) => {
        const queryClient = seeded();

        await invalidateTeamProjects(queryClient, "team-1");

        expect(stale(queryClient, queryKey)).toBe(true);
    });

    it.each([
        ["another Team's Project", projectKeys.detail("p2")],
        ["another Team's Project list", projectKeys.listByTeam("team-2")],
        ["the Team's Project move targets", projectKeys.moveTargets("p1")],
    ])("leaves %s fresh", async (_name, queryKey) => {
        const queryClient = seeded();

        await invalidateTeamProjects(queryClient, "team-1");

        expect(stale(queryClient, queryKey)).toBe(false);
    });
});
