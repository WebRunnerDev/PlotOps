import { beforeEach, describe, expect, it, vi } from "vitest";

const upsert = vi.fn();
const from = vi.fn(() => ({ upsert }));

vi.mock("@/shared/api/supabase", () => ({ supabase: { from } }));
vi.mock("@/shared/api/session-user", () => ({
    getSessionUser: vi.fn(async () => ({ id: "me" })),
}));

const { addTaskWatch } = await import("./notifications-api");

describe("addTaskWatch", () => {
    beforeEach(() => {
        upsert.mockReset();
        upsert.mockResolvedValue({ error: null });
        from.mockClear();
    });

    // ON CONFLICT DO UPDATE checks the existing row against the UPDATE
    // policy (`user_id = auth.uid()`), so adding someone who already
    // watches failed with 42501 (BUG-198). DO NOTHING checks INSERT only.
    it("ignores an existing Watch instead of updating it", async () => {
        await addTaskWatch({
            projectId: "project",
            taskId: "task",
            userId: "teammate",
        });

        expect(from).toHaveBeenCalledWith("task_watchers");
        expect(upsert).toHaveBeenCalledWith(
            { project_id: "project", task_id: "task", user_id: "teammate" },
            { ignoreDuplicates: true, onConflict: "task_id,user_id" }
        );
    });

    it("watches as the signed-in user when no user is given", async () => {
        await addTaskWatch({ projectId: "project", taskId: "task" });

        expect(upsert.mock.calls[0]?.[0]).toMatchObject({ user_id: "me" });
    });

    it("throws the database error", async () => {
        const error = { code: "42501", message: "denied" };
        upsert.mockResolvedValue({ error });

        await expect(
            addTaskWatch({ projectId: "project", taskId: "task" })
        ).rejects.toBe(error);
    });
});
