import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import { useGitAttach } from "@/features/tasks/model/use-git-attach";

const mocks = vi.hoisted(() => ({
    fetchPullRequest: vi.fn(),
    onGitLinkChange: vi.fn(),
    onLinkedCommitChange: vi.fn(),
    toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/auth", () => ({ useAuth: () => ({ user: undefined }) }));
vi.mock("@/features/boards", () => ({
    matchesAllowedHeadPatterns: (branch: string, patterns: string[]) =>
        patterns.length === 0 ||
        patterns.some((pattern) => branch.startsWith(pattern)),
}));
vi.mock("@/features/git-integration", () => ({
    fetchCommitBySha: vi.fn(),
    fetchPullRequest: mocks.fetchPullRequest,
    isGitHubApiError: () => false,
}));

const remotePr = {
    head_ref: "feat/a",
    merged_at: null,
    number: 7,
    state: "open",
    url: "https://github.com/acme/web/pull/7",
};

type Hook = ReturnType<typeof setup>["result"];

function confirm(result: Hook, kind: "branch" | "pr", draft: string) {
    act(() => {
        result.current.openAttach(kind);
    });
    act(() => {
        result.current.setDraft(draft);
    });
    act(() => {
        result.current.handleAttachConfirm();
    });
}

function setup({ canEdit = true } = {}) {
    return renderHook(
        (properties: { canEdit: boolean; task: Task }) =>
            useGitAttach({
                allowedHeadPatterns: ["feat/"],
                boardId: "board",
                githubToken: "token",
                onGitLinkChange: mocks.onGitLinkChange,
                onLinkedCommitChange: mocks.onLinkedCommitChange,
                repositories: [{ fullName: "acme/web", id: "web" }],
                ...properties,
            }),
        { initialProps: { canEdit, task: task("one") } }
    );
}

/** Starts a PR lookup that answers when the returned function is called. */
function startLookup(result: Hook) {
    let answer: ((pr: typeof remotePr) => void) | undefined;
    mocks.fetchPullRequest.mockReturnValueOnce(
        new Promise<typeof remotePr>((resolve) => {
            answer = resolve;
        })
    );
    confirm(result, "pr", "7");
    expect(result.current.attachLoading).toBe(true);
    return () =>
        act(async () => {
            answer?.(remotePr);
            await Promise.resolve();
        });
}

function task(id: string) {
    return { gitLinks: [], id, key: "TASK-1", title: "A" } as unknown as Task;
}

describe("useGitAttach", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("links the PR GitHub returns and closes the form", async () => {
        const { result } = setup();
        const answer = startLookup(result);
        await answer();

        expect(mocks.onGitLinkChange).toHaveBeenCalledWith(
            expect.objectContaining({ repositoryId: "web" }),
            { pr: { number: 7, state: "open", url: remotePr.url } }
        );
        expect(result.current.attach).toBeNull();
        expect(result.current.attachLoading).toBe(false);
    });

    it("drops a lookup in flight when the form closes", async () => {
        const { result } = setup();
        const answer = startLookup(result);
        act(() => {
            result.current.closeAttach();
        });
        await answer();

        expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
        expect(mocks.toast.success).not.toHaveBeenCalled();
    });

    it("drops a lookup in flight and the form when the Task changes", async () => {
        const { rerender, result } = setup();
        const answer = startLookup(result);
        rerender({ canEdit: true, task: task("two") });
        await answer();

        expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
        expect(result.current.attach).toBeNull();
        expect(result.current.draft).toBe("");
    });

    it("links a branch that fits the Allowed head patterns at once", () => {
        const { result } = setup();
        confirm(result, "branch", "feat/a");

        expect(mocks.onGitLinkChange).toHaveBeenCalledWith(
            expect.objectContaining({ repositoryId: "web" }),
            { branchName: "feat/a" }
        );
        expect(result.current.pendingBranch).toBeNull();
    });

    it("asks first about a branch outside the patterns, then links it", () => {
        const { result } = setup();
        confirm(result, "branch", "other/a");
        expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
        expect(result.current.pendingBranch?.branchName).toBe("other/a");

        act(() => {
            result.current.confirmPendingBranch();
        });
        expect(mocks.onGitLinkChange).toHaveBeenCalledWith(
            expect.objectContaining({ repositoryId: "web" }),
            { branchName: "other/a" }
        );
        expect(result.current.pendingBranch).toBeNull();
    });

    it("writes nothing without the edit right", () => {
        const { result } = setup({ canEdit: false });
        confirm(result, "branch", "feat/a");

        expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
    });
});
