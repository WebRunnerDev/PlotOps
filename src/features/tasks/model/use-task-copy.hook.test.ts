import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useTaskCopy } from "@/features/tasks/model/use-task-copy";

const mocks = vi.hoisted(() => ({
    copyRichText: vi.fn(),
    toast: { error: vi.fn(), success: vi.fn() },
    writeText: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/custom-fields", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useProjectCustomFields: () => ({ fields: [] }),
    useTaskCustomFieldValues: () => ({ valueByFieldId: new Map() }),
}));
vi.mock("@/features/tasks/model/task-sprints-port", () => ({
    useTaskSprintsPort: () => ({ useBoardSprints: () => ({ data: [] }) }),
}));
vi.mock("@/shared/ui/rich-text-editor/copy-rich-text", () => ({
    copyRichTextToClipboard: mocks.copyRichText,
}));

const one = { id: "one", key: "TASK-1", type: "task" } as Task;

function setup({ detailsLoaded = true } = {}) {
    return renderHook(
        ({ task }) =>
            useTaskCopy({
                boardId: "board",
                boardName: "Main",
                description: "",
                detailsLoaded,
                isArchived: false,
                projectId: "project",
                projectLabels: [],
                projectSlug: "web",
                projectTasks: [],
                relatedTasks: [],
                statusColumn: undefined,
                task,
                title: "Draft title",
            }),
        { initialProps: { task: one } }
    );
}

describe("useTaskCopy", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.resetAllMocks();
        vi.useFakeTimers();
        mocks.copyRichText.mockResolvedValue(true);
        mocks.writeText.mockImplementation(() => Promise.resolve());
        vi.stubGlobal("navigator", {
            clipboard: { writeText: mocks.writeText },
        });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("copies the Task's link and marks it copied for a moment", async () => {
        const { result } = setup();
        await act(() => result.current.handleCopyTaskLink());

        expect(mocks.writeText).toHaveBeenCalledExactlyOnceWith(
            expect.stringMatching(/\/projects\/web\/tasks\/TASK-1$/)
        );
        expect(result.current.copiedTaskLink).toBe(true);
        act(() => vi.advanceTimersByTime(1500));
        expect(result.current.copiedTaskLink).toBe(false);
    });

    it("copies the Title as it is being edited", async () => {
        const { result } = setup();
        await act(() => result.current.handleCopyTaskText());

        expect(mocks.copyRichText).toHaveBeenCalledExactlyOnceWith(
            expect.any(String),
            expect.stringContaining("Draft title")
        );
        expect(result.current.copiedTaskText).toBe(true);
        act(() => vi.advanceTimersByTime(1500));
        expect(result.current.copiedTaskText).toBe(false);
    });

    it("copies no text before the Task's details load", async () => {
        const { result } = setup({ detailsLoaded: false });
        await act(() => result.current.handleCopyTaskText());

        expect(mocks.copyRichText).not.toHaveBeenCalled();
    });

    it.each([
        {
            copy: "handleCopyTaskLink",
            mark: "copiedTaskLink",
            refuse: () =>
                mocks.writeText.mockRejectedValue(new Error("denied")),
        },
        {
            copy: "handleCopyTaskText",
            mark: "copiedTaskText",
            refuse: () => mocks.copyRichText.mockResolvedValue(false),
        },
    ] as const)(
        "reports it when the clipboard refuses $copy",
        async ({ copy, mark, refuse }) => {
            refuse();
            const { result } = setup();
            await act(() => result.current[copy]());

            expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
                "copyFailed"
            );
            expect(result.current[mark]).toBe(false);
        }
    );

    it("drops both marks when another Task opens", async () => {
        const { rerender, result } = setup();
        await act(() => result.current.handleCopyTaskLink());
        await act(() => result.current.handleCopyTaskText());
        rerender({ task: { ...one, id: "two" } });

        expect(result.current.copiedTaskLink).toBe(false);
        expect(result.current.copiedTaskText).toBe(false);
    });
});
