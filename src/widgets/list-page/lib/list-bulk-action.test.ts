import { describe, expect, it } from "vitest";

import type { ListTask } from "@/features/list";

import {
    type ListBulkAction,
    type ListBulkChange,
    ListBulkChangedSinceError,
    listBulkColumnChoices,
    type ListBulkContext,
    type ListBulkResult,
    type ListBulkStep,
    planListBulkAction,
    runListBulkAction,
    skippedToSelect,
} from "@/widgets/list-page/lib/list-bulk-action";

const MAIN = "b-main";
const SECOND = "b-second";

const CONTEXT: ListBulkContext = {
    columnsByBoardId: new Map([
        [
            MAIN,
            [
                { id: "todo", isDone: false, name: "To Do" },
                { id: "done", isDone: true, name: "Done" },
            ],
        ],
        [
            SECOND,
            [
                { id: "todo", isDone: false, name: "To Do" },
                { id: "shipped", isDone: true, name: " done " },
                { id: "qa", isDone: false, name: "QA" },
            ],
        ],
    ]),
    sprintBoardIds: new Map([
        ["s-main", MAIN],
        ["s-second", SECOND],
    ]),
};

function describeStep(step: ListBulkStep | undefined) {
    if (!step) return "none";
    if (step.kind === "change") return step.change;
    if (step.kind === "skip") return `skip: ${step.reason}`;
    return "unchanged";
}

/** What the plan does with the only Task: its change, or why not. */
function planOne(action: ListBulkAction, fields: Partial<ListTask> = {}) {
    const [step] = planListBulkAction(action, [task(fields)], CONTEXT);
    return describeStep(step);
}

function task(fields: Partial<ListTask> = {}): ListTask {
    return {
        boardId: MAIN,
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

const ARCHIVED = { archivedAt: "2026-12-02T10:00:00.000Z" };
const EPIC = { type: "epic" as const };

describe("planListBulkAction", () => {
    it.each<[string, ListBulkAction, Partial<ListTask>, unknown]>([
        [
            "sets the Assignee",
            { assigneeId: "u-2", kind: "assignee" },
            { assignee: { id: "u-1", name: "One" } },
            { assigneeId: "u-2", kind: "assignee" },
        ],
        [
            "clears the Assignee",
            { assigneeId: null, kind: "assignee" },
            { assignee: { id: "u-1", name: "One" } },
            { assigneeId: null, kind: "assignee" },
        ],
        [
            "leaves the same Assignee",
            { assigneeId: "u-1", kind: "assignee" },
            { assignee: { id: "u-1", name: "One" } },
            "unchanged",
        ],
        [
            "leaves an unassigned Task unassigned",
            { assigneeId: null, kind: "assignee" },
            {},
            "unchanged",
        ],
        [
            "sets the Priority",
            { kind: "priority", priority: "urgent" },
            {},
            { kind: "priority", priority: "urgent" },
        ],
        [
            "leaves the same Priority",
            { kind: "priority", priority: "medium" },
            {},
            "unchanged",
        ],
        [
            "plans a Label add for the write even when the row shows that Label",
            { kind: "addLabel", labelId: "l-1" },
            { labelIds: ["l-1"] },
            { kind: "addLabel", labelId: "l-1" },
        ],
        [
            "plans a Label removal for the write even when the row lacks that Label",
            { kind: "removeLabel", labelId: "l-1" },
            { labelIds: ["l-2"] },
            { kind: "removeLabel", labelId: "l-1" },
        ],
        [
            "skips an archived Task for a Label",
            { kind: "addLabel", labelId: "l-1" },
            ARCHIVED,
            "skip: archived",
        ],
        [
            "moves to the column of that name on the Task's Board",
            { columnName: "Done", kind: "column" },
            {},
            { kind: "status", status: "done" },
        ],
        [
            "matches the column name by trimmed, any-case text",
            { columnName: "Done", kind: "column" },
            { boardId: SECOND },
            { kind: "status", status: "shipped" },
        ],
        [
            "skips a Task whose Board has no column of that name",
            { columnName: "QA", kind: "column" },
            {},
            "skip: noColumn",
        ],
        [
            "leaves a Task already in that column",
            { columnName: "to do", kind: "column" },
            {},
            "unchanged",
        ],
        [
            "puts the Task in a Sprint of its own Board",
            { kind: "sprint", sprintId: "s-main" },
            {},
            { kind: "sprint", sprintId: "s-main" },
        ],
        [
            "moves the Task to the Backlog",
            { kind: "sprint", sprintId: null },
            { sprintId: "s-main" },
            { kind: "sprint", sprintId: null },
        ],
        [
            "skips a Task on another Board than the Sprint",
            { kind: "sprint", sprintId: "s-second" },
            {},
            "skip: sprintOtherBoard",
        ],
        [
            "skips an Epic for a Sprint",
            { kind: "sprint", sprintId: "s-main" },
            EPIC,
            "skip: epicNoSprint",
        ],
        [
            "leaves a Task already in that Sprint",
            { kind: "sprint", sprintId: "s-main" },
            { sprintId: "s-main" },
            "unchanged",
        ],
        [
            "leaves an Epic in no Sprint when the target is the Backlog",
            { kind: "sprint", sprintId: null },
            EPIC,
            "unchanged",
        ],
        [
            "sets the Estimate",
            { estimate: 5, kind: "estimate" },
            { estimate: 3 },
            { estimate: 5, kind: "estimate" },
        ],
        [
            "clears the Estimate",
            { estimate: null, kind: "estimate" },
            { estimate: 3 },
            { estimate: null, kind: "estimate" },
        ],
        [
            "leaves the same Estimate",
            { estimate: 3, kind: "estimate" },
            { estimate: 3 },
            "unchanged",
        ],
        [
            "skips an Epic for an Estimate",
            { estimate: 5, kind: "estimate" },
            EPIC,
            "skip: epicNoEstimate",
        ],
        ["archives the Task", { kind: "archive" }, {}, { kind: "archive" }],
        [
            "leaves an archived Task archived",
            { kind: "archive" },
            ARCHIVED,
            "unchanged",
        ],
        [
            "skips an archived Task for an edit",
            { kind: "priority", priority: "urgent" },
            ARCHIVED,
            "skip: archived",
        ],
    ])("%s", (_title, action, fields, expected) => {
        expect(planOne(action, fields)).toEqual(expected);
    });

    it("plans each selected Task in the order given", () => {
        const steps = planListBulkAction(
            { columnName: "QA", kind: "column" },
            [
                task({ boardId: SECOND, id: "a" }),
                task({ id: "b" }),
                task({ boardId: SECOND, id: "c", status: "qa" }),
            ],
            CONTEXT
        );
        expect(steps.map((step) => [step.task.id, describeStep(step)])).toEqual(
            [
                ["a", { kind: "status", status: "qa" }],
                ["b", "skip: noColumn"],
                ["c", "unchanged"],
            ]
        );
    });
});

const PRIORITY: ListBulkChange = { kind: "priority", priority: "high" };

function changeStep(fields: Partial<ListTask>): ListBulkStep {
    return { change: PRIORITY, kind: "change", task: task(fields) };
}

/** Each Task's outcome: "changed", "unchanged" or "skip: <reason>". */
function outcomes(result: Awaited<ReturnType<typeof runListBulkAction>>) {
    return {
        changed: result.changed.map((item) => item.id),
        skipped: result.skipped.map((item) => `${item.task.id} ${item.reason}`),
        unchanged: result.unchanged.map((item) => item.id),
    };
}

/** A Postgres error as supabase-js throws it. */
function serverError(message: string, code = "P0001") {
    return Object.assign(new Error(message), { code });
}

describe("runListBulkAction", () => {
    it("changes every Task it can and lists the refused one with its reason", async () => {
        const result = await runListBulkAction(
            [
                changeStep({ id: "a" }),
                changeStep({ id: "b" }),
                changeStep({ id: "c" }),
            ],
            async (item) => {
                if (item.id === "b") throw serverError("network down");
                return true;
            }
        );
        expect(outcomes(result)).toEqual({
            changed: ["a", "c"],
            skipped: ["b failed"],
            unchanged: [],
        });
    });

    it("lists a Task as unchanged when its write finds the value already set", async () => {
        const result = await runListBulkAction(
            [changeStep({ id: "a" }), changeStep({ id: "b" })],
            async (item) => item.id === "a"
        );
        expect(outcomes(result)).toEqual({
            changed: ["a"],
            skipped: [],
            unchanged: ["b"],
        });
    });

    it.each([
        [
            "A Task cannot enter Done while an open blocker exists",
            "P0001",
            "openBlocker",
        ],
        [
            "A Parent Task cannot enter Done while Subtasks are not Done",
            "P0001",
            "subtasksNotDone",
        ],
        [
            "A Parent Task cannot be archived while Subtasks are still active",
            "P0001",
            "subtasksActive",
        ],
        ["Task is archived and cannot be modified", "P0001", "archived"],
        ["Only Manager+ can change Sprint membership", "42501", "forbidden"],
        ["permission denied for table tasks", "42501", "forbidden"],
        ["Failed to fetch", "", "failed"],
    ])("reads «%s» (%s) as %s", async (message, code, reason) => {
        const result = await runListBulkAction(
            [changeStep({ id: "a" })],
            async () => {
                throw serverError(message, code);
            }
        );
        expect(outcomes(result).skipped).toEqual([`a ${reason}`]);
    });

    it("lists a Task whose undo write finds it changed since as changedSince", async () => {
        const result = await runListBulkAction(
            [changeStep({ id: "a" })],
            async () => {
                throw new ListBulkChangedSinceError();
            }
        );
        expect(outcomes(result).skipped).toEqual(["a changedSince"]);
    });

    it("tries a Task refused by a Done gate again once another Task went through", async () => {
        const done = new Set<string>();
        const result = await runListBulkAction(
            [changeStep({ id: "blocked" }), changeStep({ id: "blocker" })],
            async (item) => {
                if (item.id === "blocked" && !done.has("blocker")) {
                    throw serverError(
                        "A Task cannot enter Done while an open blocker exists"
                    );
                }
                done.add(item.id);
                return true;
            }
        );
        expect(outcomes(result).changed).toEqual(["blocker", "blocked"]);
    });

    it("does not try a gated Task again when the only other Task of the pass was refused", async () => {
        const sent: string[] = [];
        const result = await runListBulkAction(
            [changeStep({ id: "parent" }), changeStep({ id: "other" })],
            async (item) => {
                sent.push(item.id);
                if (item.id === "parent") {
                    throw serverError(
                        "A Parent Task cannot enter Done while Subtasks are not Done"
                    );
                }
                throw serverError("permission denied for table tasks", "42501");
            }
        );
        expect(sent).toEqual(["parent", "other"]);
        expect(outcomes(result).skipped).toEqual([
            "parent subtasksNotDone",
            "other forbidden",
        ]);
    });

    it("sends a Subtask before its Parent Task", async () => {
        const sent: string[] = [];
        await runListBulkAction(
            [
                changeStep({ id: "parent" }),
                changeStep({ id: "subtask", parentId: "parent" }),
            ],
            async (item) => {
                sent.push(item.id);
                return true;
            }
        );
        expect(sent).toEqual(["subtask", "parent"]);
    });

    it("reports planned skips and unchanged Tasks, skips in the order given", async () => {
        const result = await runListBulkAction(
            [
                changeStep({ id: "a" }),
                { kind: "skip", reason: "noColumn", task: task({ id: "b" }) },
                { kind: "unchanged", task: task({ id: "c" }) },
            ],
            async () => {
                throw serverError("Failed to fetch", "");
            }
        );
        expect(outcomes(result)).toEqual({
            changed: [],
            skipped: ["a failed", "b noColumn"],
            unchanged: ["c"],
        });
    });

    it("reports progress out of every selected Task, the planned skips and unchanged ones finished before the first write", async () => {
        const progress: string[] = [];
        await runListBulkAction(
            [
                changeStep({ id: "a" }),
                { kind: "skip", reason: "noColumn", task: task({ id: "b" }) },
                { kind: "unchanged", task: task({ id: "c" }) },
                changeStep({ id: "d" }),
            ],
            async (item) => {
                if (item.id === "a") throw serverError("Failed to fetch", "");
                return true;
            },
            (finished, total) => progress.push(`${finished}/${total}`)
        );
        expect(progress).toEqual(["2/4", "3/4", "4/4"]);
    });
});

describe("listBulkColumnChoices", () => {
    it.each<[string, string[], string[]]>([
        [
            "offers only the columns of the selected Tasks' Board",
            [MAIN],
            ["To Do", "Done"],
        ],
        [
            "offers a column name the selected Boards share once, as the first Board names it",
            [MAIN, SECOND],
            ["To Do", "Done", "QA"],
        ],
        ["offers nothing for a Board without columns", ["b-unknown"], []],
    ])("%s", (_title, boardIds, expected) => {
        const selected = boardIds.map((boardId, index) =>
            task({ boardId, id: `t-${index}` })
        );
        expect(
            listBulkColumnChoices(selected, CONTEXT.columnsByBoardId).map(
                (column) => column.name.trim()
            )
        ).toEqual(expected);
    });
});

describe("skippedToSelect", () => {
    const result: ListBulkResult = {
        changed: [task({ id: "a" })],
        skipped: [
            { reason: "failed", task: task({ id: "b" }) },
            { reason: "noColumn", task: task({ id: "c" }) },
        ],
        unchanged: [],
    };
    const shown = ["a", "b", "c"].map((id) => task({ id }));

    it.each<[string, string[], string[], string[] | undefined]>([
        ["selects the skipped Tasks shown", ["a", "b", "c"], [], ["b", "c"]],
        ["selects only the skipped Tasks still shown", ["a", "b"], [], ["b"]],
        ["offers nothing when no skipped Task is shown", ["a"], [], undefined],
        [
            "offers nothing when the skipped Tasks shown are already the selection",
            ["a", "b", "c"],
            ["c", "b"],
            undefined,
        ],
        [
            "selects the skipped Tasks shown instead of a larger selection",
            ["a", "b", "c"],
            ["a", "b", "c"],
            ["b", "c"],
        ],
    ])("%s", (_title, shownIds, selectedIds, expected) => {
        expect(
            skippedToSelect(
                result,
                shown.filter((item) => shownIds.includes(item.id)),
                new Set(selectedIds)
            )
        ).toEqual(expected);
    });
});
