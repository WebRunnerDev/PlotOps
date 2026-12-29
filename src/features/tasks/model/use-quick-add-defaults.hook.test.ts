import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useQuickAddDefaults } from "./use-quick-add-defaults";

const state = vi.hoisted(() => ({
    actorId: "user-1",
    boards: [] as object[],
    members: [] as object[],
}));

vi.mock("@/features/auth", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActorId: () => state.actorId,
}));
vi.mock("@/features/boards", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useProjectBoards: () => ({ data: state.boards }),
}));
vi.mock("@/features/projects", () => ({
    useProject: () => ({ data: { owner_id: "user-1" } }),
    useProjectMembers: () => ({ data: state.members }),
}));
vi.mock("@/features/teams", () => ({
    useTeamOwnerProfile: () => ({ data: { id: "user-1" } }),
}));

function defaultsOf(boardId: string) {
    return renderHook(() => useQuickAddDefaults("project-1", boardId)).result
        .current;
}

beforeEach(() => {
    state.actorId = "user-1";
    state.members = [];
    state.boards = [
        { autoAssignToCreator: true, defaultTaskType: "bug", id: "board-1" },
        { autoAssignToCreator: false, defaultTaskType: "story", id: "board-2" },
    ];
});

describe("useQuickAddDefaults", () => {
    it("takes the type and auto-assign of the given Board", () => {
        expect(defaultsOf("board-1")).toMatchObject({
            assigneeId: "user-1",
            type: "bug",
        });
        expect(defaultsOf("board-2")).toMatchObject({
            assigneeId: null,
            type: "story",
        });
    });

    it("leaves the Task unassigned when the Team has a Member besides the Owner", () => {
        state.members = [{ user_id: "user-2" }];

        expect(defaultsOf("board-1").assigneeId).toBeNull();
    });

    it("assigns the Task to whoever acts, the demo actor too", () => {
        state.actorId = "guest-actor";

        expect(defaultsOf("board-1").assigneeId).toBe("guest-actor");
    });

    it("falls back to an unassigned Task before the Boards load", () => {
        state.boards = [];

        expect(defaultsOf("board-1")).toMatchObject({
            assigneeId: null,
            type: "task",
        });
    });
});
