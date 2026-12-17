import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useTasksUiStore } from "@/entities/task";
import { useTaskSwap } from "@/features/tasks/model/use-task-swap";

const parent = { id: "parent" } as Task;
const child = { id: "child", parentId: "parent" } as Task;

function setup(task: Task, taskSwapFromId?: string) {
    useTasksUiStore.setState({ taskSwapEpoch: 1, taskSwapFromId });
    return renderHook(() =>
        useTaskSwap({
            archivedTasks: [],
            projectTasks: [],
            task,
            tasks: [parent, child],
        })
    ).result;
}

describe("useTaskSwap", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
        useTasksUiStore.setState({
            taskSwapEpoch: 0,
            taskSwapFromId: undefined,
        });
    });

    it.each([
        { direction: "forward", from: "parent", name: "a Subtask", to: child },
        { direction: "back", from: "child", name: "its parent", to: parent },
    ])("slides $direction to $name, then ends", ({ direction, from, to }) => {
        const result = setup(to, from);
        expect(result.current).toEqual({
            shouldAnimateTaskSwap: true,
            taskSwapDirection: direction,
            taskSwapEpoch: 1,
        });

        act(() => vi.advanceTimersByTime(350));
        expect(result.current.shouldAnimateTaskSwap).toBe(false);
    });

    it("does not slide when a Task opens on its own", () => {
        expect(setup(child).current.shouldAnimateTaskSwap).toBe(false);
    });
});
