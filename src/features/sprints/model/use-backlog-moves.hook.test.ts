import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useBacklogMoves } from "@/features/sprints/model/use-backlog-moves";

const mocks = vi.hoisted(() => ({
    moveTasks: { isPending: false },
    moveTasksToSprint: vi.fn(),
    toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() },
    updateTaskDetails: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/sprints/model/use-sprints", () => ({
    useSprintMutations: () => ({
        moveTasks: mocks.moveTasks,
        moveTasksToSprint: mocks.moveTasksToSprint,
    }),
}));
vi.mock("@/features/tasks", () => ({
    useProjectEpics: () => ({
        epicsById: new Map([["epic", { id: "epic", title: "Epic" }]]),
    }),
    useUpdateTask: () => ({ updateTaskDetails: mocks.updateTaskDetails }),
}));

const tasks = [
    { id: "a" },
    { id: "b" },
    { epicId: "epic", id: "in-epic" },
    { id: "subtask", parentId: "a" },
] as Task[];

/** The moves with Tasks `a` and `b` selected. */
function setup() {
    const view = renderHook(
        ({ boardId }) =>
            useBacklogMoves({ boardId, projectId: "project", tasks }),
        { initialProps: { boardId: "one" } }
    );
    act(() => view.result.current.setRowSelection({ a: true, b: true }));
    expect(view.result.current.selectedCount).toBe(2);
    return view;
}

describe("useBacklogMoves", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.moveTasks.isPending = false;
        mocks.moveTasksToSprint.mockImplementation((ids: string[]) =>
            Promise.resolve(ids.map((taskId) => ({ taskId })))
        );
    });

    it.each([
        { target: "sprint", targetSprintId: "sprint" },
        { target: "backlog", targetSprintId: null },
    ])(
        "moves the selected Tasks to $target and clears the selection",
        async ({ target, targetSprintId }) => {
            const { result } = setup();
            await act(async () => result.current.handleBulkMove(target));

            expect(mocks.moveTasksToSprint).toHaveBeenCalledExactlyOnceWith(
                ["a", "b"],
                targetSprintId
            );
            expect(result.current.selectedCount).toBe(0);
            expect(result.current.bulkMoveValue).toBeUndefined();
        }
    );

    it("leaves out a Task whose row was unselected", async () => {
        const { result } = setup();
        act(() => result.current.setRowSelection({ a: false, b: true }));
        await act(async () => result.current.handleBulkMove("sprint"));

        expect(mocks.moveTasksToSprint).toHaveBeenCalledExactlyOnceWith(
            ["b"],
            "sprint"
        );
    });

    it("keeps the selection of Tasks that did not move", async () => {
        const { result } = setup();
        await act(() => result.current.handleMoveMany(["a"], "sprint"));

        expect(result.current.rowSelection).toEqual({ b: true });
    });

    it("keeps the selection and reports it when the move is refused", async () => {
        mocks.moveTasksToSprint.mockRejectedValue(new Error("refused"));
        const { result } = setup();
        await act(async () => result.current.handleBulkMove("sprint"));

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "sprints.moveManyFailed"
        );
        expect(result.current.selectedCount).toBe(2);
    });

    it("reports a refused move of one Task as such", async () => {
        mocks.moveTasksToSprint.mockRejectedValue(new Error("refused"));
        const { result } = setup();
        await act(() => result.current.handleMoveMany(["a"], "sprint"));

        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "sprints.moveFailed"
        );
    });

    it("adds Tasks to an Epic and clears the selection", () => {
        const { result } = setup();
        act(() => result.current.handleAddToEpic(["a", "b"], "epic"));

        expect(mocks.updateTaskDetails.mock.calls).toEqual([
            ["a", { epicId: "epic" }],
            ["b", { epicId: "epic" }],
        ]);
        expect(mocks.toast.success).toHaveBeenCalledOnce();
        expect(result.current.selectedCount).toBe(0);
    });

    it("skips a Subtask dropped on an Epic and says why", () => {
        const { result } = setup();
        act(() => result.current.handleAddToEpic(["subtask"], "epic"));

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
        expect(mocks.toast.message).toHaveBeenCalledExactlyOnceWith(
            "epics.subtasksFollowParent"
        );
        expect(result.current.selectedCount).toBe(2);
    });

    it("does nothing for a Task already in the Epic", () => {
        const { result } = setup();
        act(() => result.current.handleAddToEpic(["in-epic"], "epic"));

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
        expect(mocks.toast.success).not.toHaveBeenCalled();
        expect(result.current.selectedCount).toBe(2);
    });

    it("says a move is running while the request is", () => {
        mocks.moveTasks.isPending = true;

        expect(setup().result.current.isMoving).toBe(true);
    });

    it("drops the selection when the Board changes", () => {
        const { rerender, result } = setup();
        rerender({ boardId: "two" });

        expect(result.current.selectedCount).toBe(0);
    });

    it("keeps the selection when the same Board renders again", () => {
        const { rerender, result } = setup();
        rerender({ boardId: "one" });

        expect(result.current.selectedCount).toBe(2);
    });
});
