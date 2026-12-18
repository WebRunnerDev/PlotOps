import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useTasksUiStore } from "@/entities/task";
import { PARENT_GATE_ERROR } from "@/features/tasks/lib/task-structure";
import { useTaskArchiveActions } from "@/features/tasks/model/use-task-archive-actions";

const mocks = vi.hoisted(() => ({
    archiveTask: vi.fn(),
    deleteTask: vi.fn(),
    restoreTask: vi.fn(),
    toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/tasks/model/use-archive-tasks", () => ({
    useArchiveTasks: () => ({
        archiveTask: mocks.archiveTask,
        restoreTask: mocks.restoreTask,
    }),
}));
vi.mock("@/features/tasks/model/use-delete-tasks", () => ({
    useDeleteTasks: () => ({ deleteTask: mocks.deleteTask }),
}));

/** A request that ends when the returned function is called. */
function holdRequest(request: typeof mocks.archiveTask) {
    let finish: (() => void) | undefined;
    request.mockReturnValue(
        new Promise<void>((resolve) => {
            finish = resolve;
        })
    );
    return () =>
        act(async () => {
            finish?.();
            await Promise.resolve();
        });
}

const selected = () => useTasksUiStore.getState().selectedTaskId;

function setup({ archived = false } = {}) {
    const { result } = renderHook(() =>
        useTaskArchiveActions({
            boardId: "board",
            projectId: "project",
            task: {
                archivedAt: archived ? "2026-12-01" : undefined,
                id: "task",
                key: "TASK-1",
                title: "Title",
            } as Task,
        })
    );
    return result;
}

describe("useTaskArchiveActions", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.resetAllMocks();
        useTasksUiStore.setState({ selectedTaskId: "task" });
    });

    it("closes the drawer before it archives the Task", async () => {
        mocks.archiveTask.mockImplementation(() => {
            expect(selected()).toBeUndefined();
            return Promise.resolve();
        });
        const result = setup();
        await act(() => result.current.handleArchive());

        expect(mocks.archiveTask).toHaveBeenCalledExactlyOnceWith("task");
        expect(mocks.toast.success).toHaveBeenCalledOnce();
        expect(result.current.isArchiving).toBe(false);
    });

    it("reports a refused archive", async () => {
        mocks.archiveTask.mockRejectedValue(new Error("boom"));
        const result = setup();
        await act(() => result.current.handleArchive());

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "archive.archiveFailed"
        );
        expect(result.current.isArchiving).toBe(false);
    });

    it("says that its Subtasks keep a Task from being archived", async () => {
        mocks.archiveTask.mockRejectedValue(
            new Error(PARENT_GATE_ERROR.active_subtasks)
        );
        const result = setup();
        await act(() => result.current.handleArchive());

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "subtasks.archiveRefused"
        );
    });

    it("says that its Subtasks keep a Task from being deleted", async () => {
        mocks.deleteTask.mockRejectedValue(
            new Error(PARENT_GATE_ERROR.subtasks_exist)
        );
        const result = setup({ archived: true });
        act(() => result.current.openDeleteDialog());
        await act(() => result.current.handleConfirmDelete());

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "subtasks.deleteRefused"
        );
    });

    it("sends one archive while it runs", async () => {
        const finish = holdRequest(mocks.archiveTask);
        const result = setup();
        act(() => void result.current.handleArchive());
        expect(result.current.isArchiving).toBe(true);
        act(() => void result.current.handleArchive());

        expect(mocks.archiveTask).toHaveBeenCalledOnce();
        await finish();
    });

    it("sends one restore while it runs", async () => {
        const finish = holdRequest(mocks.restoreTask);
        const result = setup({ archived: true });
        act(() => void result.current.handleRestore());
        expect(result.current.isRestoring).toBe(true);
        act(() => void result.current.handleRestore());

        expect(mocks.restoreTask).toHaveBeenCalledOnce();
        await finish();
    });

    it("sends one delete and keeps the dialog while it runs", async () => {
        const finish = holdRequest(mocks.deleteTask);
        const result = setup({ archived: true });
        act(() => result.current.openDeleteDialog());
        act(() => void result.current.handleConfirmDelete());
        expect(result.current.isDeleting).toBe(true);
        act(() => {
            result.current.closeDeleteDialog();
            void result.current.handleConfirmDelete();
        });

        expect(result.current.deleteTarget).not.toBeNull();
        expect(mocks.deleteTask).toHaveBeenCalledOnce();
        await finish();
        expect(result.current.deleteTarget).toBeNull();
    });

    it("restores an archived Task and keeps it open", async () => {
        const result = setup({ archived: true });
        await act(() => result.current.handleRestore());

        expect(mocks.restoreTask).toHaveBeenCalledExactlyOnceWith("task");
        expect(selected()).toBe("task");
    });

    it("archives no archived Task", async () => {
        const result = setup({ archived: true });
        await act(() => result.current.handleArchive());

        expect(mocks.archiveTask).not.toHaveBeenCalled();
    });

    it("restores no Task that is not archived", async () => {
        const result = setup();
        await act(() => result.current.handleRestore());

        expect(mocks.restoreTask).not.toHaveBeenCalled();
    });

    it("deletes the Task only after the dialog, then closes the drawer", async () => {
        const result = setup({ archived: true });
        await act(() => result.current.handleConfirmDelete());
        expect(mocks.deleteTask).not.toHaveBeenCalled();

        act(() => result.current.openDeleteDialog());
        expect(result.current.deleteTarget).toEqual({
            id: "task",
            key: "TASK-1",
            title: "Title",
        });
        await act(() => result.current.handleConfirmDelete());

        // The drawer shows the Task: hiding it first would close the drawer.
        expect(mocks.deleteTask).toHaveBeenCalledExactlyOnceWith("task", {
            hideFirst: false,
        });
        expect(result.current.deleteTarget).toBeNull();
        expect(selected()).toBeUndefined();
    });

    it("keeps the dialog and the drawer when the delete is refused", async () => {
        mocks.deleteTask.mockRejectedValue(new Error("boom"));
        const result = setup({ archived: true });
        act(() => result.current.openDeleteDialog());
        await act(() => result.current.handleConfirmDelete());

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "tasks.deleteFailed"
        );
        expect(result.current.deleteTarget).not.toBeNull();
        expect(result.current.isDeleting).toBe(false);
        expect(selected()).toBe("task");
    });

    it("closes the delete dialog on Cancel", () => {
        const result = setup({ archived: true });
        act(() => result.current.openDeleteDialog());
        act(() => result.current.closeDeleteDialog());

        expect(result.current.deleteTarget).toBeNull();
        expect(mocks.deleteTask).not.toHaveBeenCalled();
    });
});
