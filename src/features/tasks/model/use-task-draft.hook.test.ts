import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useTasksUiStore } from "@/entities/task";
import { TASK_DESCRIPTION_MAX_LENGTH } from "@/features/tasks/model/constants";
import { useTaskDraft } from "@/features/tasks/model/use-task-draft";

const mocks = vi.hoisted(() => ({
    toast: { error: vi.fn() },
    updateTaskDetails: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const one = { id: "one", title: "Title" } as Task;

function setup(fields: Partial<Parameters<typeof useTaskDraft>[0]> = {}) {
    const properties = {
        canEdit: true,
        detailsLoaded: true,
        savedDescription: "<p>Saved</p>",
        task: one,
        updateTaskDetails: mocks.updateTaskDetails,
        ...fields,
    };
    const { rerender, result } = renderHook(useTaskDraft, {
        initialProps: properties,
    });
    return {
        change: (next: Partial<typeof properties>) =>
            rerender({ ...properties, ...next }),
        result,
    };
}

describe("useTaskDraft", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.resetAllMocks();
        useTasksUiStore.setState({ selectedTaskId: "one" });
    });

    it("saves the trimmed title", () => {
        const { result } = setup();
        act(() => result.current.changeTitle(" New "));
        act(() => result.current.commitTitle());

        expect(mocks.updateTaskDetails).toHaveBeenCalledExactlyOnceWith("one", {
            title: "New",
        });
    });

    it("turns line breaks in the title into spaces", () => {
        const { result } = setup();
        act(() => result.current.changeTitle("a\nb"));

        expect(result.current.title).toBe("a b");
    });

    it("brings the saved title back instead of saving an empty one", () => {
        const { result } = setup();
        act(() => result.current.changeTitle("  "));
        act(() => result.current.commitTitle());

        expect(result.current.title).toBe("Title");
        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("saves an edited Description", async () => {
        const { result } = setup();
        act(() => result.current.changeDescription("<p>New</p>"));
        expect(result.current.descriptionDirty).toBe(true);
        await act(() => result.current.commitDescription());

        expect(mocks.updateTaskDetails).toHaveBeenCalledExactlyOnceWith("one", {
            description: "<p>New</p>",
        });
        expect(result.current.descriptionDirty).toBe(false);
    });

    it("saves the text the editor gives once its uploads end", async () => {
        const { result } = setup();
        act(() => result.current.changeDescription("<p>Uploading</p>"));
        result.current.descriptionEditorReference.current = {
            waitForIdle: () => Promise.resolve("<p>Uploaded</p>"),
        } as never;
        await act(() => result.current.commitDescription());

        expect(mocks.updateTaskDetails).toHaveBeenCalledExactlyOnceWith("one", {
            description: "<p>Uploaded</p>",
        });
    });

    it("does not save a Description nobody edited", async () => {
        const { result } = setup();
        await act(() => result.current.commitDescription("<p>Normalised</p>"));

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("refuses a Description that is too long and brings the saved one back", async () => {
        const { result } = setup();
        act(() =>
            result.current.changeDescription(
                `<p>${"a".repeat(TASK_DESCRIPTION_MAX_LENGTH + 1)}</p>`
            )
        );
        await act(() => result.current.commitDescription());

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
        expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
            "fields.descriptionTooLong"
        );
        expect(result.current.description).toBe("<p>Saved</p>");
    });

    it.each([
        { fields: { canEdit: false }, reason: "without the edit right" },
        {
            fields: { detailsLoaded: false },
            reason: "before the saved one loads",
        },
    ])("saves no Description $reason", async ({ fields }) => {
        const { result } = setup(fields);
        act(() => result.current.changeDescription("<p>New</p>"));
        await act(() => result.current.commitDescription());

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("saves no title without the edit right", () => {
        const { result } = setup({ canEdit: false });
        act(() => result.current.changeTitle("New"));
        act(() => result.current.commitTitle());

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("shows a change saved elsewhere", () => {
        const { change, result } = setup();
        change({
            savedDescription: "<p>Theirs</p>",
            task: { ...one, title: "Theirs" },
        });

        expect(result.current.title).toBe("Theirs");
        expect(result.current.description).toBe("<p>Theirs</p>");
    });

    it("keeps the text being edited when the Task changes elsewhere", () => {
        const { change, result } = setup();
        act(() => {
            result.current.changeTitle("Mine");
            result.current.changeDescription("<p>Mine</p>");
        });
        change({
            savedDescription: "<p>Theirs</p>",
            task: { ...one, title: "Theirs" },
        });

        expect(result.current.title).toBe("Mine");
        expect(result.current.description).toBe("<p>Mine</p>");
    });

    it("drops both drafts when another Task opens", async () => {
        const { change, result } = setup();
        act(() => {
            result.current.changeTitle("Mine");
            result.current.changeDescription("<p>Mine</p>");
        });
        change({
            savedDescription: "<p>Other</p>",
            task: { id: "two", title: "Other" } as Task,
        });

        expect(result.current.title).toBe("Other");
        expect(result.current.description).toBe("<p>Other</p>");
        await act(() => result.current.commitDescription("<p>Late</p>"));
        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
    });

    it("saves the Description before it opens a mentioned Task", async () => {
        const { result } = setup();
        act(() => result.current.changeDescription("<p>New</p>"));
        mocks.updateTaskDetails.mockImplementation(() => {
            expect(useTasksUiStore.getState().selectedTaskId).toBe("one");
        });
        await act(() => result.current.openMentionedTask("two"));

        expect(mocks.updateTaskDetails).toHaveBeenCalledOnce();
        expect(useTasksUiStore.getState().selectedTaskId).toBe("two");
    });
});
