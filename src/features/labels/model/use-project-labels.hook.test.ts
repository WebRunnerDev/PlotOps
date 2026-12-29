import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AlreadyTakenError } from "@/shared/lib/already-taken-error";

import type { ProjectLabel } from "./types";

import { useProjectLabels } from "./use-project-labels";

const mocks = vi.hoisted(() => ({
    createProjectLabel: vi.fn(),
    fetchProjectLabels: vi.fn(),
    moveProjectLabel: vi.fn(),
    updateProjectLabel: vi.fn(),
}));

vi.mock("@/features/labels/api/resolve-labels-provider", () => ({
    resolveLabelsProvider: () => mocks,
}));
// A Guest session opens no Realtime channel.
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => true,
}));

const BUG_LABEL: ProjectLabel = {
    color: "red",
    id: "label-1",
    name: "bug",
    projectId: "project-1",
};

async function renderLabels() {
    const queryClient = new QueryClient({
        defaultOptions: {
            mutations: { retry: false },
            queries: { retry: false },
        },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useProjectLabels("project-1"), {
        wrapper,
    });
    await waitFor(() => {
        expect(result.current.labels).toHaveLength(1);
    });
    return result;
}

beforeEach(() => {
    mocks.fetchProjectLabels.mockReset();
    mocks.moveProjectLabel.mockReset();
    mocks.fetchProjectLabels.mockResolvedValue([BUG_LABEL]);
});

describe("useProjectLabels moveLabelToProject", () => {
    it("reports a moved Label as moved", async () => {
        mocks.moveProjectLabel.mockImplementation(async () => {});
        const result = await renderLabels();

        await expect(
            result.current.moveLabelToProject("label-1", "project-2")
        ).resolves.toBe("moved");
        expect(mocks.moveProjectLabel).toHaveBeenCalledWith(
            "label-1",
            "project-2"
        );
    });

    it.each([
        ["Postgres", { code: "23505" }],
        ["Guest Mode", new AlreadyTakenError("taken")],
    ])(
        "reports a name %s finds taken in the target Project as duplicate",
        async (_source, error) => {
            mocks.moveProjectLabel.mockRejectedValue(error);
            const result = await renderLabels();

            await expect(
                result.current.moveLabelToProject("label-1", "project-2")
            ).resolves.toBe("duplicate");
        }
    );

    it.each([
        ["a Label the Project no longer has", "label-gone", "project-2"],
        ["a move into the Label's own Project", "label-1", "project-1"],
    ])(
        "reports %s as unchanged, without a write",
        async (_case, labelId, target) => {
            const result = await renderLabels();

            await expect(
                result.current.moveLabelToProject(labelId, target)
            ).resolves.toBe("unchanged");
            expect(mocks.moveProjectLabel).not.toHaveBeenCalled();
        }
    );
});

describe("useProjectLabels, a name Guest Mode finds taken", () => {
    const taken = new AlreadyTakenError("taken");

    it("gives no id for an added Label", async () => {
        mocks.createProjectLabel.mockRejectedValue(taken);
        const result = await renderLabels();

        await expect(result.current.addLabel("new")).resolves.toBeNull();
    });

    it("gives no id for a copied Label", async () => {
        mocks.createProjectLabel.mockRejectedValue(taken);
        const result = await renderLabels();

        await expect(
            result.current.copyLabelToProject("label-1", "project-2")
        ).resolves.toBeNull();
    });

    it("reports a rename as not done", async () => {
        mocks.updateProjectLabel.mockRejectedValue(taken);
        const result = await renderLabels();

        await expect(
            result.current.renameLabel("label-1", "new")
        ).resolves.toBe(false);
    });
});
