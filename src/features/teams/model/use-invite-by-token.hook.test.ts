import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    accept: vi.fn(),
    claim: vi.fn(),
    preview: vi.fn(),
    teams: [] as Array<{ id: string; owner_id: string }>,
    user: null as null | { id: string },
}));

vi.mock("@/features/auth", () => ({
    useAuth: () => ({ isLoading: false, user: state.user }),
}));

vi.mock("@/features/teams/api/team-members-api", () => ({
    acceptInviteByToken: state.accept,
    claimInviteByToken: state.claim,
    getInviteByToken: state.preview,
}));

vi.mock("./use-teams", () => ({
    useTeams: () => ({ data: state.teams, isLoading: false }),
}));

const { useInviteByToken } = await import("./use-invite-by-token");

const USER = { id: "user-1" };
const PREVIEW = { is_claimed: false, kind: "email", team_id: "team-new" };

/** `count` Teams the user joined but does not own. */
function joinedTeams(count: number) {
    return Array.from({ length: count }, (_, index) => ({
        id: `team-${index}`,
        owner_id: "someone-else",
    }));
}

async function renderLoaded() {
    const view = renderHook(() => useInviteByToken("token-1"));
    await waitFor(() => {
        expect(view.result.current.invite).not.toBeNull();
    });
    return view;
}

beforeEach(() => {
    vi.resetAllMocks();
    state.user = USER;
    state.teams = [];
    state.preview.mockResolvedValue({ data: [PREVIEW], error: null });
});

describe("useInviteByToken", () => {
    it("a signed-out visitor loads no preview", () => {
        state.user = null;
        const { result } = renderHook(() => useInviteByToken("token-1"));

        expect(result.current.isLoading).toBe(false);
        expect(state.preview).not.toHaveBeenCalled();
    });

    it("a token that names no invite ends with none", async () => {
        state.preview.mockResolvedValue({ data: [], error: null });
        const { result } = renderHook(() => useInviteByToken("token-1"));

        await waitFor(() => {
            expect(state.preview).toHaveBeenCalledWith("token-1");
            expect(result.current.isLoading).toBe(false);
        });
        expect(result.current.invite).toBeNull();
    });

    it("a refused accept rejects with the server's error", async () => {
        const refusal = { message: "team_memberships_cap" };
        state.accept.mockResolvedValue({ error: refusal });
        const { result } = await renderLoaded();

        await act(async () => {
            await expect(result.current.accept()).rejects.toBe(refusal);
        });
        expect(result.current.isActing).toBe(false);
    });

    it("a claim shows the preview read after it", async () => {
        state.claim.mockResolvedValue({ error: null });
        const { result } = await renderLoaded();
        state.preview.mockResolvedValue({
            data: [{ ...PREVIEW, is_claimed: true }],
            error: null,
        });

        await act(() => result.current.claim());

        expect(result.current.invite?.is_claimed).toBe(true);
    });

    it("a claim whose preview read fails still succeeds and keeps the old one", async () => {
        state.claim.mockResolvedValue({ error: null });
        const { result } = await renderLoaded();
        state.preview.mockRejectedValue(new Error("offline"));

        await act(() => result.current.claim());

        expect(result.current.invite).toMatchObject(PREVIEW);
    });

    it("the Team cap is reached at 10 joined Teams", async () => {
        state.teams = joinedTeams(10);
        const { result } = await renderLoaded();
        expect(result.current.isMembershipCapReached).toBe(true);
    });

    it("the Team cap does not stop an invite to a Team already joined", async () => {
        state.teams = [
            ...joinedTeams(9),
            { id: PREVIEW.team_id, owner_id: "someone-else" },
        ];
        const { result } = await renderLoaded();
        expect(result.current.isMembershipCapReached).toBe(false);
    });
});
