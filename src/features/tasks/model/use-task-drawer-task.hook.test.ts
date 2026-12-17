import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTasksUiStore } from "@/entities/task";
import { useTaskDrawerTask } from "@/features/tasks/model/use-task-drawer-task";

type Listed = { boardId: string; id: string };

const mocks = vi.hoisted(() => ({
    archived: [] as { boardId: string; id: string }[],
    board: { isLoading: false, tasks: [] as { boardId: string; id: string }[] },
    cachedBoardId: undefined as string | undefined,
    navigate: vi.fn(),
    project: [] as { boardId: string; id: string }[],
    projectWithArchived: [] as { boardId: string; id: string }[],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => mocks.navigate,
}));
vi.mock("@/features/tasks/lib/resolve-cached-task-board-id", () => ({
    resolveCachedTaskBoardId: () => mocks.cachedBoardId,
}));
vi.mock("@/features/tasks/model/use-board-tasks", () => ({
    useBoardTasks: () => mocks.board,
}));
vi.mock("@/features/tasks/model/use-archived-tasks", () => ({
    useArchivedTasks: (_project: string, _board: string, enabled: boolean) => ({
        data: enabled ? mocks.archived : undefined,
        isFetched: enabled,
    }),
}));
// As in React Query, a list loaded before is returned to a disabled query too.
vi.mock("@/features/tasks/model/use-project-tasks", () => ({
    useProjectTasks: (
        _project: string,
        _enabled: boolean,
        { includeArchived = false } = {}
    ) => ({
        data: includeArchived ? mocks.projectWithArchived : mocks.project,
    }),
}));

const listed = (id: string, boardId = "main"): Listed => ({ boardId, id });

function setup({ isSelected = true } = {}) {
    useTasksUiStore.setState({
        selectedTaskId: isSelected ? "task" : undefined,
    });
    return renderHook(() =>
        useTaskDrawerTask({ boardId: "main", projectId: "project" })
    ).result.current;
}

describe("useTaskDrawerTask", () => {
    afterEach(cleanup);

    beforeEach(() => {
        mocks.navigate.mockReset();
        mocks.archived = [];
        mocks.board = { isLoading: false, tasks: [] };
        mocks.cachedBoardId = undefined;
        mocks.project = [];
        mocks.projectWithArchived = [];
    });

    it("gives the Project's unarchived Tasks for mentions and Subtasks", () => {
        mocks.board.tasks = [listed("task")];
        mocks.project = [listed("task"), listed("other", "second")];

        expect(setup().projectTasks).toBe(mocks.project);
    });

    it("shows the selected Task of the Board", () => {
        mocks.board.tasks = [listed("other"), listed("task")];

        expect(setup().task).toBe(mocks.board.tasks[1]);
        expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it("shows the selected Task from the Board's archive", () => {
        mocks.archived = [listed("task")];

        expect(setup().task).toBe(mocks.archived[0]);
        expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it.each([
        {
            from: "a loaded list",
            prepare: () => {
                mocks.cachedBoardId = "second";
            },
        },
        {
            from: "the Project's Tasks, archived ones too",
            prepare: () => {
                mocks.projectWithArchived = [listed("task", "second")];
            },
        },
    ])("opens the Board of a Task found in $from", ({ prepare }) => {
        prepare();

        expect(setup().task).toBeUndefined();
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({
            params: { boardId: "second", projectId: "project" },
            search: { task: "task" },
            to: "/projects/$projectId/boards/$boardId",
        });
    });

    it("waits for the Board's Tasks before it looks elsewhere", () => {
        mocks.board.isLoading = true;
        mocks.cachedBoardId = "second";
        mocks.projectWithArchived = [listed("task", "second")];
        setup();

        expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it("stays on the Board whose archive has the Task, whatever an older list says", () => {
        mocks.archived = [listed("task")];
        mocks.projectWithArchived = [listed("task", "second")];

        expect(setup().task).toBe(mocks.archived[0]);
        expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it("opens no other Board when no Task is selected", () => {
        mocks.cachedBoardId = "second";
        mocks.projectWithArchived = [listed("task", "second")];

        expect(setup({ isSelected: false }).task).toBeUndefined();
        expect(mocks.navigate).not.toHaveBeenCalled();
    });
});
