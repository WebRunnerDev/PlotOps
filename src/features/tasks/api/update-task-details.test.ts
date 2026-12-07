import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ error: null }));
vi.mock("@/shared/api/supabase", () => ({ supabase: { rpc } }));

const { updateTaskDetails } = await import("./tasks-api");

describe("updateTaskDetails", () => {
    beforeEach(() => {
        rpc.mockClear();
    });

    it("leaves the Labels alone by not sending p_label_ids (SQL default null)", async () => {
        await updateTaskDetails("task_1", { title: "Renamed" });

        expect(rpc).toHaveBeenCalledWith("update_task_details", {
            p_patch: { title: "Renamed" },
            p_task_id: "task_1",
        });
    });

    it("clears the Labels with an empty list when given null", async () => {
        await updateTaskDetails("task_1", {}, null);

        expect(rpc).toHaveBeenCalledWith("update_task_details", {
            p_label_ids: [],
            p_patch: {},
            p_task_id: "task_1",
        });
    });

    it("replaces the Labels with the given ids", async () => {
        await updateTaskDetails("task_1", {}, ["label_1"]);

        expect(rpc).toHaveBeenCalledWith("update_task_details", {
            p_label_ids: ["label_1"],
            p_patch: {},
            p_task_id: "task_1",
        });
    });
});
