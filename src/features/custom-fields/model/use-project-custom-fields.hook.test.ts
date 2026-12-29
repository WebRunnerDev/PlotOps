import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AlreadyTakenError } from "@/shared/lib/already-taken-error";

import type { ProjectCustomField } from "./types";

import { useProjectCustomFields } from "./use-project-custom-fields";

const provider = vi.hoisted(() => ({
    copyProjectCustomField: vi.fn(),
    createProjectCustomField: vi.fn(),
    fetchProjectCustomFields: vi.fn(),
    updateProjectCustomField: vi.fn(),
}));

vi.mock("@/features/custom-fields/api/resolve-custom-fields-provider", () => ({
    resolveCustomFieldsProvider: () => provider,
}));
// A Guest session opens no Realtime channel.
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => true,
}));

const FIELD: ProjectCustomField = {
    appliesTo: ["bug"],
    id: "field-1",
    name: "Expected",
    position: 0,
    projectId: "project-1",
    systemKey: undefined,
};

async function renderFields() {
    const queryClient = new QueryClient({
        defaultOptions: {
            mutations: { retry: false },
            queries: { retry: false },
        },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useProjectCustomFields("project-1"), {
        wrapper,
    });
    await waitFor(() => {
        expect(result.current.fields).toHaveLength(1);
    });
    return result;
}

beforeEach(() => {
    const taken = new AlreadyTakenError("taken");
    provider.copyProjectCustomField.mockReset().mockRejectedValue(taken);
    provider.createProjectCustomField.mockReset().mockRejectedValue(taken);
    provider.updateProjectCustomField.mockReset().mockRejectedValue(taken);
    provider.fetchProjectCustomFields.mockReset().mockResolvedValue([FIELD]);
});

describe("useProjectCustomFields, a name Guest Mode finds taken", () => {
    it("gives no id for an added field", async () => {
        const result = await renderFields();

        await expect(
            result.current.addCustomField({ appliesTo: ["bug"], name: "new" })
        ).resolves.toBeNull();
    });

    it("gives no id for a copied field", async () => {
        const result = await renderFields();

        await expect(
            result.current.copyCustomFieldToProject("field-1", "project-2")
        ).resolves.toBeNull();
    });

    it("reports a rename as not done", async () => {
        const result = await renderFields();

        await expect(
            result.current.renameCustomField("field-1", "new")
        ).resolves.toBe(false);
    });
});
