import { describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ error: null }));
vi.mock("@/shared/api/supabase", () => ({ supabase: { rpc } }));

const { persistTaskMoves } = await import("./tasks-api");

describe("persistTaskMoves", () => {
    it("asks the RPC to keep the status of a Task the move only renumbered (#424)", async () => {
        await persistTaskMoves("board_1", [
            { id: "a", position: 0, status: "done" },
            { id: "b", keepStatus: true, position: 1, status: "done" },
        ]);

        expect(rpc).toHaveBeenCalledWith("persist_task_moves", {
            p_board_id: "board_1",
            p_updates: [
                { id: "a", position: 0, status: "done" },
                { id: "b", keep_status: true, position: 1, status: "done" },
            ],
        });
    });
});
