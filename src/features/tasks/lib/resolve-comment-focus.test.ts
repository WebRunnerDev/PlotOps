import { describe, expect, it } from "vitest";

import { resolveCommentFocus } from "./resolve-comment-focus";

const loaded = { isError: false, isLoading: false };

describe("resolveCommentFocus", () => {
    it("waits while there is no Comment to focus", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c1" }],
                focusCommentId: undefined,
                freshFetch: undefined,
            })
        ).toEqual({ step: "wait" });
    });

    it("waits while the Comments first load", () => {
        expect(
            resolveCommentFocus({
                comments: [],
                focusCommentId: "c1",
                freshFetch: undefined,
                isError: false,
                isLoading: true,
            })
        ).toEqual({ step: "wait" });
    });

    it("waits after a failed load, so Retry may still bring the Comment", () => {
        expect(
            resolveCommentFocus({
                comments: [],
                focusCommentId: "c1",
                freshFetch: { commentId: "c1", settled: true },
                isError: true,
                isLoading: false,
            })
        ).toEqual({ step: "wait" });
    });

    it("highlights the Comment when the loaded list holds it", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }, { id: "c1" }],
                focusCommentId: "c1",
                freshFetch: undefined,
            })
        ).toEqual({ commentId: "c1", step: "highlight" });
    });

    it("fetches the Comments again when the cached list lacks the Comment", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }],
                focusCommentId: "c1",
                freshFetch: undefined,
            })
        ).toEqual({ commentId: "c1", step: "refetch" });
    });

    it("fetches again when the last fresh fetch was for another Comment", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }],
                focusCommentId: "c1",
                freshFetch: { commentId: "c9", settled: true },
            })
        ).toEqual({ commentId: "c1", step: "refetch" });
    });

    it("waits while the fresh fetch for the Comment runs", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }],
                focusCommentId: "c1",
                freshFetch: { commentId: "c1", settled: false },
            })
        ).toEqual({ step: "wait" });
    });

    it("highlights the Comment the fresh fetch brought", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }, { id: "c1" }],
                focusCommentId: "c1",
                freshFetch: { commentId: "c1", settled: true },
            })
        ).toEqual({ commentId: "c1", step: "highlight" });
    });

    it("drops the focus when the fresh fetch settled without the Comment", () => {
        expect(
            resolveCommentFocus({
                ...loaded,
                comments: [{ id: "c0" }],
                focusCommentId: "c1",
                freshFetch: { commentId: "c1", settled: true },
            })
        ).toEqual({ step: "drop" });
    });
});
