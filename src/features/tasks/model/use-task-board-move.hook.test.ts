import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";
import type { BoardColumn, ProjectBoardRecord } from "@/features/boards";

import { useTasksUiStore } from "@/entities/task";
import {
    PARENT_GATE_ERROR,
    TASK_DONE_ERROR,
} from "@/features/tasks/lib/task-structure";
import { useTaskBoardMove } from "@/features/tasks/model/use-task-board-move";

const mocks = vi.hoisted(() => ({
    loadColumns: vi.fn(),
    move: vi.fn(),
    navigate: vi.fn(),
    toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => mocks.navigate,
}));
vi.mock("@/features/boards", () => ({ resolveBoardsProvider: () => ({}) }));
vi.mock("@/features/guest-mode", () => ({ isGuest: () => false }));
vi.mock("@/features/tasks/model/load-move-target-columns", () => ({
    loadMoveTargetColumns: mocks.loadColumns,
}));
vi.mock("@/features/tasks/model/use-move-task-to-board", () => ({
    useMoveTaskToBoard: () => ({ moveTaskToOtherBoard: mocks.move }),
}));
vi.mock("@/features/tasks/model/task-sprints-port", () => ({
    useTaskSprintsPort: () => ({
        useBoardSprints: () => ({
            data: ["active", "draft", "closed", "canceled"].map((state) => ({
                id: state,
                state,
            })),
        }),
    }),
}));

const columns = [{ id: "doing", name: "Doing" }] as BoardColumn[];
const targetColumns = [
    { id: "queue", name: "Queue" },
    { id: "theirs", name: "Doing" },
] as BoardColumn[];

function setup({ canMoveToSprint = true, task = {} as Partial<Task> } = {}) {
    const { result } = renderHook(() =>
        useTaskBoardMove({
            boardId: "main",
            boards: [
                { id: "main", name: "Main" },
                { id: "second", name: "Second" },
            ] as ProjectBoardRecord[],
            canMoveToSprint,
            columns,
            projectId: "project",
            task: {
                boardId: "main",
                id: "task",
                status: "doing",
                ...task,
            } as Task,
        })
    );
    return result;
}

/** The dialog open for the second Board. */
async function setupOpen(options?: Parameters<typeof setup>[0]) {
    const result = setup(options);
    await act(() => result.current.openMoveToBoard("second"));
    expect(result.current.moveTarget).not.toBeNull();
    return result;
}

describe("useTaskBoardMove", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.resetAllMocks();
        mocks.loadColumns.mockResolvedValue(targetColumns);
        useTasksUiStore.setState({ selectedTaskId: "task" });
    });

    it("opens the dialog on the column of the same name, in the Backlog", async () => {
        const result = await setupOpen();

        expect(result.current.moveTarget).toMatchObject({
            boardId: "second",
            boardName: "Second",
            columnId: "theirs",
            sprintId: null,
        });
        expect(result.current.isLoadingMoveColumns).toBe(false);
    });

    it("offers only Draft and Active Sprints", async () => {
        const result = await setupOpen();

        expect(
            result.current.movePlanningSprints.map((sprint) => sprint.id)
        ).toEqual(["active", "draft"]);
    });

    it.each([
        { boardId: "main", name: "the Task's own Board", task: {} },
        {
            boardId: "second",
            name: "a Board for an archived Task",
            task: { archivedAt: "2026-12-01" },
        },
    ])("does not open for $name", async ({ boardId, task }) => {
        const result = setup({ task });
        await act(() => result.current.openMoveToBoard(boardId));

        expect(mocks.loadColumns).not.toHaveBeenCalled();
        expect(result.current.moveTarget).toBeNull();
    });

    it.each([
        {
            columns: () => Promise.reject(new Error("offline")),
            name: "cannot be loaded",
        },
        { columns: () => Promise.resolve([]), name: "are none" },
    ])(
        "reports it when the Board's columns $name",
        async ({ columns: load }) => {
            mocks.loadColumns.mockImplementation(load);
            const result = setup();
            await act(() => result.current.openMoveToBoard("second"));

            expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
                "boards.taskMoveFailed"
            );
            expect(result.current.moveTarget).toBeNull();
            expect(result.current.isLoadingMoveColumns).toBe(false);
        }
    );

    it("moves to the chosen column and Sprint and opens that Board", async () => {
        const result = await setupOpen();
        act(() => result.current.chooseMoveColumn("queue" as Task["status"]));
        act(() => result.current.chooseMoveSprint("draft"));
        await act(() => result.current.handleConfirmMove());

        expect(mocks.move).toHaveBeenCalledExactlyOnceWith(
            "task",
            "second",
            "queue",
            "draft"
        );
        expect(result.current.moveTarget).toBeNull();
        expect(useTasksUiStore.getState().selectedTaskId).toBeUndefined();
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                params: { boardId: "second", projectId: "project" },
            })
        );
    });

    it("moves to the Backlog whoever cannot choose a Sprint", async () => {
        const result = await setupOpen({ canMoveToSprint: false });
        act(() => result.current.chooseMoveSprint("draft"));
        await act(() => result.current.handleConfirmMove());

        expect(mocks.move).toHaveBeenCalledExactlyOnceWith(
            "task",
            "second",
            "theirs",
            null
        );
    });

    it.each([
        { message: "boom", toast: "boards.taskMoveFailed" },
        {
            message:
                "Every Subtask on the source Board must move with the Task",
            toast: "boards.taskMoveSubtasksChanged",
        },
        {
            message: TASK_DONE_ERROR.open_blocker,
            toast: "taskLinks.blockedDoneRefused",
        },
        {
            message: PARENT_GATE_ERROR.incomplete_subtasks,
            toast: "subtasks.doneRefused",
        },
    ])(
        "keeps the dialog and shows $toast when the move is refused",
        async ({ message, toast }) => {
            mocks.move.mockRejectedValue(new Error(message));
            const result = await setupOpen();
            await act(() => result.current.handleConfirmMove());

            expect(mocks.toast.error.mock.calls.map(([text]) => text)).toEqual([
                toast,
            ]);
            expect(result.current.moveTarget).not.toBeNull();
            expect(result.current.isMoving).toBe(false);
            expect(useTasksUiStore.getState().selectedTaskId).toBe("task");
            expect(mocks.navigate).not.toHaveBeenCalled();
        }
    );

    it("cannot be closed or sent again while the move runs", async () => {
        let finish: (() => void) | undefined;
        mocks.move.mockReturnValue(
            new Promise<void>((resolve) => {
                finish = resolve;
            })
        );
        const result = await setupOpen();
        act(() => void result.current.handleConfirmMove());
        expect(result.current.isMoving).toBe(true);
        act(() => {
            result.current.closeMoveDialog();
            void result.current.handleConfirmMove();
        });

        expect(result.current.moveTarget).not.toBeNull();
        expect(mocks.move).toHaveBeenCalledOnce();
        await act(async () => {
            finish?.();
            await Promise.resolve();
        });
    });

    it("closes on Cancel without a move", async () => {
        const result = await setupOpen();
        act(() => result.current.closeMoveDialog());

        expect(result.current.moveTarget).toBeNull();
        expect(mocks.move).not.toHaveBeenCalled();
    });
});
