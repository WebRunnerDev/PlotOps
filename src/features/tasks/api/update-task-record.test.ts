import { beforeEach, describe, expect, it, vi } from "vitest";

/** The rows `update … select("id")` returns: what RLS let through. */
let updatedRows: Array<{ id: string }> = [];
const select = vi.fn(async () => ({ data: updatedRows, error: null }));
const eq = vi.fn(() => ({ select }));
const update = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ update }));
vi.mock("@/shared/api/supabase", () => ({ supabase: { from } }));

const { updateTaskRecord } = await import("./tasks-api");

describe("updateTaskRecord", () => {
    beforeEach(() => {
        updatedRows = [];
        vi.clearAllMocks();
    });

    it("resolves when the row was updated", async () => {
        updatedRows = [{ id: "task_1" }];

        await expect(
            updateTaskRecord("task_1", { status: "done" })
        ).resolves.toBeUndefined();
        expect(update).toHaveBeenCalledWith({ status: "done" });
    });

    it("throws a permission error (42501) when RLS let no row through", async () => {
        await expect(
            updateTaskRecord("task_1", { status: "done" })
        ).rejects.toMatchObject({ code: "42501" });
    });
});
