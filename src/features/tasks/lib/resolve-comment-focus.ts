// Rule: a focus or navigation target looked up in a cached list is
// confirmed against a fresh fetch before it is given up. The Comments of a
// Task stay cached (no Realtime, 30 s staleTime), so a Comment a teammate
// added since, found by a List search or named by a notification, is not in
// them yet: "not in the cache" means "fetch again", and only a fresh fetch
// that settles without it means "gone".

/** A fresh fetch of the Comments asked for a focus Comment the cache lacked. */
export type CommentFocusFetch = { commentId: string; settled: boolean };

/** What the panel does next with the Comment it was asked to focus. */
type CommentFocusStep =
    | { commentId: string; step: "highlight" }
    | { commentId: string; step: "refetch" }
    | { step: "drop" }
    | { step: "wait" };

export function resolveCommentFocus(input: {
    comments: readonly { id: string }[];
    focusCommentId: string | undefined;
    freshFetch: CommentFocusFetch | undefined;
    isError: boolean;
    isLoading: boolean;
}): CommentFocusStep {
    const { comments, focusCommentId, freshFetch, isError, isLoading } = input;
    // A failed load keeps the focus: Retry may still bring the Comment.
    if (!focusCommentId || isLoading || isError) return { step: "wait" };
    if (comments.some((comment) => comment.id === focusCommentId)) {
        return { commentId: focusCommentId, step: "highlight" };
    }
    if (freshFetch?.commentId !== focusCommentId) {
        return { commentId: focusCommentId, step: "refetch" };
    }
    // Missing/deleted Comment: the Task stays open; the focus goes quietly.
    return freshFetch.settled ? { step: "drop" } : { step: "wait" };
}
