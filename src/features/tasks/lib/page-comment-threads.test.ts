import { describe, expect, it } from "vitest";

import type { TaskComment } from "@/entities/task";

import {
    flattenCommentPages,
    pageCommentThreads,
} from "./page-comment-threads";

function comment(
    id: string,
    minute: number,
    parentId: null | string = null
): TaskComment {
    return {
        body: id,
        createdAt: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString(),
        id,
        parentId,
        projectId: "p",
        taskId: "t",
        updatedAt: "",
    } as TaskComment;
}

const ids = (comments: readonly TaskComment[]) =>
    comments.map((item) => item.id);

// Roots r1..r5, one a minute; r2 has a reply that came after every root.
const all = [
    comment("r1", 1),
    comment("r2", 2),
    comment("r3", 3),
    comment("r4", 4),
    comment("r5", 5),
    comment("r2-reply", 9, "r2"),
];

describe("pageCommentThreads", () => {
    it("the first page holds the newest roots, oldest first", () => {
        const page = pageCommentThreads(all, undefined, 2);

        expect(ids(page.comments)).toEqual(["r4", "r5"]);
    });

    it("the first page counts every Comment, replies included", () => {
        expect(pageCommentThreads(all, undefined, 2).total).toBe(6);
    });

    it("an older page starts below the cursor and carries its roots' replies", () => {
        const first = pageCommentThreads(all, undefined, 2);

        const second = pageCommentThreads(all, first.next, 2);

        expect(ids(second.comments)).toEqual(["r2", "r3", "r2-reply"]);
    });

    it("the oldest page has no next cursor", () => {
        const first = pageCommentThreads(all, undefined, 3);

        expect(pageCommentThreads(all, first.next, 3).next).toBeUndefined();
    });

    it("a list that fits one page has no next cursor", () => {
        expect(pageCommentThreads(all, undefined, 5).next).toBeUndefined();
    });

    it("roots at the same time page by id, none skipped or repeated", () => {
        const tied = [comment("a", 1), comment("b", 1), comment("c", 1)];

        const first = pageCommentThreads(tied, undefined, 2);
        const second = pageCommentThreads(tied, first.next, 2);

        expect([...ids(second.comments), ...ids(first.comments)]).toEqual([
            "a",
            "b",
            "c",
        ]);
    });

    it("every page together is the whole list, oldest page first", () => {
        const first = pageCommentThreads(all, undefined, 2);
        const second = pageCommentThreads(all, first.next, 2);
        const third = pageCommentThreads(all, second.next, 2);

        expect(ids(flattenCommentPages([first, second, third]))).toEqual([
            "r1",
            "r2",
            "r3",
            "r2-reply",
            "r4",
            "r5",
        ]);
    });
});
