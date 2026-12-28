import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useQuickAddDefaults } from "./use-quick-add-defaults";

const state = vi.hoisted(() => ({
    boards: [] as object[],
    guest: false,
    members: [] as object[],
}));

vi.mock("@/features/auth", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/features/boards", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useProjectBoards: () => ({ data: state.boards }),
}));
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => state.guest,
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
    state.guest = false;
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

    it("assigns the Guest actor in Guest Mode", async () => {
        const { GUEST_SEED_ACTOR_ID } = await import("@/features/guest-mode");
        state.guest = true;

        expect(defaultsOf("board-1").assigneeId).toBe(GUEST_SEED_ACTOR_ID);
    });

    it("falls back to an unassigned Task before the Boards load", () => {
        state.boards = [];

        expect(defaultsOf("board-1")).toMatchObject({
            assigneeId: null,
            type: "task",
        });
    });
});
