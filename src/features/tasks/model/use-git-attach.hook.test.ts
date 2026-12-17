import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "@/entities/task";

import {
    type AttachKind,
    useGitAttach,
} from "@/features/tasks/model/use-git-attach";

const mocks = vi.hoisted(() => ({
    fetchCommitBySha: vi.fn(),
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
    fetchCommitBySha: mocks.fetchCommitBySha,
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

function confirm(result: Hook, kind: AttachKind, draft: string) {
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

/** Lets a request that has its answer ready finish. */
function settle() {
    return act(async () => {
        await Promise.resolve();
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
        vi.resetAllMocks();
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

    it("drops the question about a branch when the Task changes", () => {
        const { rerender, result } = setup();
        confirm(result, "branch", "other/a");
        expect(result.current.pendingBranch).not.toBeNull();
        rerender({ canEdit: true, task: task("two") });

        expect(result.current.pendingBranch).toBeNull();
    });

    it("links a commit found on GitHub and closes the form", async () => {
        mocks.fetchCommitBySha.mockResolvedValueOnce({ sha: "abc1234def" });
        const { result } = setup();
        confirm(result, "commit", "abc1234");
        await settle();

        expect(mocks.onLinkedCommitChange).toHaveBeenCalledExactlyOnceWith(
            "abc1234def"
        );
        expect(result.current.attach).toBeNull();
    });

    it.each([
        { draft: "feat/a", kind: "branch" },
        { draft: "7", kind: "pr" },
        { draft: "abc1234", kind: "commit" },
    ] as const)(
        "links no $kind without the edit right",
        async ({ draft, kind }) => {
            mocks.fetchPullRequest.mockResolvedValueOnce(remotePr);
            mocks.fetchCommitBySha.mockResolvedValueOnce({ sha: "abc1234def" });
            const { result } = setup({ canEdit: false });
            confirm(result, kind, draft);
            await settle();

            expect(mocks.fetchPullRequest).not.toHaveBeenCalled();
            expect(mocks.fetchCommitBySha).not.toHaveBeenCalled();
            expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
            expect(mocks.onLinkedCommitChange).not.toHaveBeenCalled();
        }
    );

    it("does not link a branch it asked about once the edit right is gone", () => {
        const { rerender, result } = setup();
        confirm(result, "branch", "other/a");
        rerender({ canEdit: false, task: task("one") });
        act(() => {
            result.current.confirmPendingBranch();
        });

        expect(mocks.onGitLinkChange).not.toHaveBeenCalled();
    });
});
