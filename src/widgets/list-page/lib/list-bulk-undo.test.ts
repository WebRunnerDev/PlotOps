import { describe, expect, it } from "vitest";

import type { ListTask } from "@/features/list";
import type { ListBulkChange } from "@/widgets/list-page/lib/list-bulk-action";

import {
    type ListBulkBefore,
    listBulkRevert,
    planListBulkUndo,
} from "@/widgets/list-page/lib/list-bulk-undo";

function task(fields: Partial<ListTask> = {}): ListTask {
    return {
        boardId: "b-main",
        boardName: "Main",
        createdAt: "2026-12-01T10:00:00.000Z",
        hasOpenBlocker: false,
        hasPr: false,
        id: "t-1",
        isDone: false,
        key: "TASK-1",
        labelIds: [],
        priority: "medium",
        prMerged: false,
        status: "todo",
        title: "One",
        type: "task",
        updatedAt: "2026-12-01T10:00:00.000Z",
        ...fields,
    };
}

const BEFORE: ListBulkBefore = { priority: "medium", status: "todo" };

describe("listBulkRevert", () => {
    it.each<[string, ListBulkChange, ListBulkBefore, unknown]>([
        [
            "puts back the previous Assignee",
            { assigneeId: "u-2", kind: "assignee" },
            { ...BEFORE, assignee: { id: "u-1" } },
            { change: { assigneeId: "u-1", kind: "assignee" } },
        ],
        [
            "unassigns a Task that had no Assignee",
            { assigneeId: "u-2", kind: "assignee" },
            BEFORE,
            { change: { assigneeId: null, kind: "assignee" } },
        ],
        [
            "puts back the previous Priority",
            { kind: "priority", priority: "urgent" },
            { ...BEFORE, priority: "low" },
            { change: { kind: "priority", priority: "low" } },
        ],
        [
            "offers no undo of a Priority for a Task that had none",
            { kind: "priority", priority: "urgent" },
            { status: "todo" },
            undefined,
        ],
        [
            "puts back the previous Estimate",
            { estimate: 8, kind: "estimate" },
            { ...BEFORE, estimate: 3 },
            { change: { estimate: 3, kind: "estimate" } },
        ],
        [
            "clears an Estimate the Task did not have",
            { estimate: 8, kind: "estimate" },
            BEFORE,
            { change: { estimate: null, kind: "estimate" } },
        ],
        [
            "moves the Task back to its previous column",
            { kind: "status", status: "done" },
            { ...BEFORE, status: "review" },
            { change: { kind: "status", status: "review" } },
        ],
        [
            "takes off again a Label the run added",
            { kind: "addLabel", labelId: "l-1" },
            BEFORE,
            { change: { kind: "removeLabel", labelId: "l-1" } },
        ],
        [
            "puts back a Label the run took off",
            { kind: "removeLabel", labelId: "l-1" },
            BEFORE,
            { change: { kind: "addLabel", labelId: "l-1" } },
        ],
        [
            "returns the Task to its previous Sprint at its place there",
            { kind: "sprint", sprintId: "s-new" },
            { ...BEFORE, sprintId: "s-old", sprintPosition: 3 },
            {
                change: { kind: "sprint", sprintId: "s-old" },
                sprintPosition: 3,
            },
        ],
        [
            "returns the Task to the Backlog at its place there",
            { kind: "sprint", sprintId: "s-new" },
            { ...BEFORE, sprintPosition: 7 },
            {
                change: { kind: "sprint", sprintId: null },
                sprintPosition: 7,
            },
        ],
        [
            "offers no undo of an archive",
            { kind: "archive" },
            BEFORE,
            undefined,
        ],
    ])("%s", (_title, set, before, expected) => {
        const revert = listBulkRevert(task(), set, before);
        expect(
            revert && {
                change: revert.change,
                ...(revert.sprintPosition === undefined
                    ? {}
                    : { sprintPosition: revert.sprintPosition }),
            }
        ).toEqual(expected);
    });

    it("keeps what the run set, to tell later whether someone changed it", () => {
        expect(
            listBulkRevert(
                task(),
                { kind: "priority", priority: "urgent" },
                BEFORE
            )?.set
        ).toEqual({ kind: "priority", priority: "urgent" });
    });
});

describe("planListBulkUndo", () => {
    /** What the undo plan does with the only Task: its write, or why not. */
    function planOne(
        set: ListBulkChange,
        before: ListBulkBefore,
        now?: ListBulkBefore
    ) {
        const revert = listBulkRevert(task(), set, before);
        if (!revert) throw new Error("no revert");
        const [step] = planListBulkUndo(
            [revert],
            new Map(now ? [["t-1", now]] : [])
        );
        if (!step) return "none";
        if (step.kind === "change") return step.change;
        if (step.kind === "skip") return `skip: ${step.reason}`;
        return "unchanged";
    }

    it.each<[string, ListBulkChange, ListBulkBefore, ListBulkBefore, unknown]>([
        [
            "puts back an Assignee the Task still has from the run",
            { assigneeId: "u-2", kind: "assignee" },
            BEFORE,
            { ...BEFORE, assignee: { id: "u-2" } },
            { assigneeId: null, kind: "assignee" },
        ],
        [
            "skips a Task whose Assignee was changed after the run",
            { assigneeId: "u-2", kind: "assignee" },
            BEFORE,
            { ...BEFORE, assignee: { id: "u-3" } },
            "skip: changedSince",
        ],
        [
            "skips a Task whose Priority was changed after the run",
            { kind: "priority", priority: "urgent" },
            BEFORE,
            { ...BEFORE, priority: "high" },
            "skip: changedSince",
        ],
        [
            "skips a Task whose Estimate was changed after the run",
            { estimate: 8, kind: "estimate" },
            BEFORE,
            { ...BEFORE, estimate: 5 },
            "skip: changedSince",
        ],
        [
            "skips a Task moved to another column after the run",
            { kind: "status", status: "done" },
            BEFORE,
            { ...BEFORE, status: "review" },
            "skip: changedSince",
        ],
        [
            "skips a Task moved to another Sprint after the run",
            { kind: "sprint", sprintId: "s-new" },
            BEFORE,
            { ...BEFORE, sprintId: "s-other" },
            "skip: changedSince",
        ],
        [
            "puts back a Sprint the Task is still in from the run",
            { kind: "sprint", sprintId: "s-new" },
            { ...BEFORE, sprintId: "s-old" },
            { ...BEFORE, sprintId: "s-new" },
            { kind: "sprint", sprintId: "s-old" },
        ],
        [
            "plans a Label undo for the write, where the Task's Labels are read",
            { kind: "addLabel", labelId: "l-1" },
            BEFORE,
            BEFORE,
            { kind: "removeLabel", labelId: "l-1" },
        ],
    ])("%s", (_title, set, before, now, expected) => {
        expect(planOne(set, before, now)).toEqual(expected);
    });

    it("skips a Task archived after the run", () => {
        expect(planOne({ kind: "priority", priority: "urgent" }, BEFORE)).toBe(
            "skip: archived"
        );
    });
});
