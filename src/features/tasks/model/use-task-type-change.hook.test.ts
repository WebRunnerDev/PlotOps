import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useTaskTypeChange } from "@/features/tasks/model/use-task-type-change";

const mocks = vi.hoisted(() => ({
    hiddenFields: vi.fn(),
    updateTaskDetails: vi.fn(),
}));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/custom-fields", () => ({
    customFieldDisplayName: (field: { name: string }) => field.name,
    useTaskTypeChangeCheck: () => ({ hiddenFields: mocks.hiddenFields }),
}));

/** Asks to turn a Bug into a Story. */
function setup() {
    const { result } = renderHook(() =>
        useTaskTypeChange({
            description: "<p>Draft</p>",
            projectId: "project",
            task: { id: "bug", type: "bug" } as Task,
            updateTaskDetails: mocks.updateTaskDetails,
        })
    );
    act(() => result.current.requestTypeChange("story"));
    return result;
}

describe("useTaskTypeChange", () => {
    afterEach(cleanup);

    beforeEach(() => {
        vi.resetAllMocks();
    });

    it("changes the type at once when no filled field gets hidden", () => {
        mocks.hiddenFields.mockReturnValue([]);
        const result = setup();

        expect(mocks.hiddenFields).toHaveBeenCalledExactlyOnceWith({
            description: "<p>Draft</p>",
            from: "bug",
            to: "story",
        });
        expect(mocks.updateTaskDetails).toHaveBeenCalledExactlyOnceWith("bug", {
            type: "story",
        });
        expect(result.current.typeChange.open).toBe(false);
    });

    it("asks first when a filled field gets hidden, then changes the type", () => {
        mocks.hiddenFields.mockReturnValue([{ name: "Steps" }]);
        const result = setup();
        const request = {
            fieldNames: ["Steps"],
            from: "bug",
            taskId: "bug",
            to: "story",
        } as const;
        expect(result.current.typeChange).toEqual({ open: true, request });
        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();

        act(() =>
            result.current.confirmTypeChange({
                ...request,
                fieldNames: [...request.fieldNames],
            })
        );
        expect(mocks.updateTaskDetails).toHaveBeenCalledExactlyOnceWith("bug", {
            type: "story",
        });
        expect(result.current.typeChange.open).toBe(false);
    });

    it("keeps the type on Cancel, and the text while the dialog closes", () => {
        mocks.hiddenFields.mockReturnValue([{ name: "Steps" }]);
        const result = setup();
        act(() => result.current.cancelTypeChange());

        expect(mocks.updateTaskDetails).not.toHaveBeenCalled();
        expect(result.current.typeChange.open).toBe(false);
        expect(result.current.typeChange.request?.fieldNames).toEqual([
            "Steps",
        ]);
    });
});
