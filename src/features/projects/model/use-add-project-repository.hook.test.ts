import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GitHubRepo } from "@/features/projects/model/types";

import { useAddProjectRepository } from "./use-projects";

const mocks = vi.hoisted(() => ({
    addProjectRepository: vi.fn(),
    fillEmptyProjectDescription: vi.fn(),
}));

vi.mock("@/features/projects/api/resolve-projects-provider", () => ({
    resolveProjectsProvider: () => ({
        addProjectRepository: mocks.addProjectRepository,
        fillEmptyProjectDescription: mocks.fillEmptyProjectDescription,
    }),
}));
vi.mock("@/features/guest-mode", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isGuest: () => true,
}));

function githubRepo(description: null | string): GitHubRepo {
    return {
        default_branch: "main",
        description,
        full_name: "acme/api",
        html_url: "https://github.com/acme/api",
        id: 7,
        name: "api",
        owner: { avatar_url: "", login: "acme" },
        private: false,
    };
}

function renderConnect() {
    const queryClient = new QueryClient({
        defaultOptions: { mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
    return renderHook(() => useAddProjectRepository("project-1"), {
        wrapper,
    }).result;
}

beforeEach(() => {
    mocks.addProjectRepository.mockReset();
    mocks.fillEmptyProjectDescription.mockReset();
    mocks.fillEmptyProjectDescription.mockResolvedValue({ error: null });
});

describe("useAddProjectRepository description (BUG-364)", () => {
    it.each([
        { case: "no description", description: null },
        { case: "a blank description", description: "  " },
    ])(
        "gives a Project with $case the linked repo's description",
        async ({ description }) => {
            mocks.addProjectRepository.mockResolvedValue({
                data: { description, id: "project-1" },
                error: null,
            });
            const result = renderConnect();

            await act(() =>
                result.current.mutateAsync(githubRepo(" Public API "))
            );

            expect(mocks.fillEmptyProjectDescription).toHaveBeenCalledWith(
                "project-1",
                "Public API"
            );
        }
    );

    it("keeps a Project's own description", async () => {
        mocks.addProjectRepository.mockResolvedValue({
            data: { description: "Our tracker", id: "project-1" },
            error: null,
        });
        const result = renderConnect();

        await act(() => result.current.mutateAsync(githubRepo("Public API")));

        expect(mocks.fillEmptyProjectDescription).not.toHaveBeenCalled();
    });

    it("writes nothing when the linked repo has no description", async () => {
        mocks.addProjectRepository.mockResolvedValue({
            data: { description: null, id: "project-1" },
            error: null,
        });
        const result = renderConnect();

        await act(() => result.current.mutateAsync(githubRepo(null)));

        expect(mocks.fillEmptyProjectDescription).not.toHaveBeenCalled();
    });

    it("writes nothing when the link is refused", async () => {
        mocks.addProjectRepository.mockResolvedValue({
            data: null,
            error: new Error("refused"),
        });
        const result = renderConnect();

        await act(() =>
            expect(
                result.current.mutateAsync(githubRepo("Public API"))
            ).rejects.toThrow("refused")
        );

        expect(mocks.fillEmptyProjectDescription).not.toHaveBeenCalled();
    });

    it("still reports the link when the description write fails", async () => {
        mocks.addProjectRepository.mockResolvedValue({
            data: { description: null, id: "project-1" },
            error: null,
        });
        mocks.fillEmptyProjectDescription.mockResolvedValue({
            error: new Error("denied"),
        });
        const result = renderConnect();

        await act(async () => {
            await expect(
                result.current.mutateAsync(githubRepo("Public API"))
            ).resolves.toMatchObject({ id: "project-1" });
        });
    });
});
