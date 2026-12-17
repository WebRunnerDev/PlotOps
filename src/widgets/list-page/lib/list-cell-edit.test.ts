import { describe, expect, it } from "vitest";

import type { ListColumn, ListTask } from "@/features/list";

import {
    editedListRow,
    listCellEditable,
    listLabelsEdit,
    listStatusPickerLoad,
    nextLabelIds,
    revertedListRow,
} from "./list-cell-edit";

const NOW = "2026-12-17T12:00:00.000Z";
const LATER = "2026-12-17T12:00:05.000Z";

const ROW: ListTask = {
    assignee: { id: "u-ann", name: "Ann" },
    boardId: "b-1",
    boardName: "Main",
    columnName: "To Do",
    createdAt: "2026-12-01T10:00:00.000Z",
    deadline: "2026-12-20",
    estimate: 3,
    hasOpenBlocker: false,
    hasPr: false,
    id: "t-1",
    isDone: false,
    key: "TASK-1",
    labelIds: ["l-api"],
    priority: "high",
    prMerged: false,
    status: "todo",
    title: "Write the docs",
    type: "task",
    updatedAt: "2026-12-10T10:00:00.000Z",
};

const EVERY_RIGHT = { canEdit: true, canEstimate: true };

describe("editedListRow", () => {
    it("moves the row to the new column by its id, name and Done flag", () => {
        const row = editedListRow(
            ROW,
            {
                column: { id: "done", isDone: true, name: "Done" },
                kind: "status",
            },
            NOW
        );
        expect(row).toMatchObject({
            columnName: "Done",
            isDone: true,
            status: "done",
        });
    });

    it.each<[string, Parameters<typeof editedListRow>[1], Partial<ListTask>]>([
        [
            "no Assignee",
            { assignee: null, kind: "assignee" },
            { assignee: undefined },
        ],
        [
            "no Priority",
            { kind: "priority", priority: null },
            { priority: undefined },
        ],
        [
            "no Deadline",
            { deadline: null, kind: "deadline" },
            { deadline: undefined },
        ],
        [
            "no Estimate",
            { estimate: null, kind: "estimate" },
            { estimate: undefined },
        ],
    ])("clears the cell for %s", (_, edit, expected) => {
        expect(editedListRow(ROW, edit, NOW)).toMatchObject(expected);
    });

    it("adds and takes off Labels and keeps the rest", () => {
        const row = editedListRow(
            { ...ROW, labelIds: ["l-api", "l-ui"] },
            { add: ["l-docs"], kind: "labels", remove: ["l-api"] },
            NOW
        );
        expect(row.labelIds).toEqual(["l-ui", "l-docs"]);
    });

    it("dates the row's last change to the edit", () => {
        expect(
            editedListRow(ROW, { kind: "priority", priority: "low" }, NOW)
                .updatedAt
        ).toBe(NOW);
    });
});

describe("revertedListRow", () => {
    it("puts back only the field that failed, keeping another cell's edit", () => {
        const failed = {
            column: { id: "done", isDone: true, name: "Done" },
            kind: "status",
        } as const;
        const shown = editedListRow(
            editedListRow(ROW, failed, NOW),
            { kind: "priority", priority: "low" },
            NOW
        );
        expect(revertedListRow(shown, ROW, failed, NOW)).toMatchObject({
            columnName: "To Do",
            isDone: false,
            priority: "low",
            status: "todo",
        });
    });

    it("dates the row back to its last change before the refused edit", () => {
        const failed = { kind: "priority", priority: "low" } as const;
        const shown = editedListRow(ROW, failed, NOW);
        expect(revertedListRow(shown, ROW, failed, NOW).updatedAt).toBe(
            ROW.updatedAt
        );
    });

    it("keeps the date of a cell edit made after the refused one", () => {
        const failed = { kind: "priority", priority: "low" } as const;
        const shown = editedListRow(
            editedListRow(ROW, failed, NOW),
            { deadline: null, kind: "deadline" },
            LATER
        );
        expect(revertedListRow(shown, ROW, failed, NOW).updatedAt).toBe(LATER);
    });
});

describe("listLabelsEdit", () => {
    it("lists the Labels ticked and unticked since the picker opened", () => {
        expect(listLabelsEdit(["l-api", "l-ui"], ["l-ui", "l-docs"])).toEqual({
            add: ["l-docs"],
            kind: "labels",
            remove: ["l-api"],
        });
    });

    it("is nothing when the ticks end as they started", () => {
        expect(listLabelsEdit(["l-api"], ["l-api"])).toBeUndefined();
    });
});

describe("nextLabelIds", () => {
    it("applies the edit to the Labels the Task has now, keeping one added meanwhile", () => {
        expect(
            nextLabelIds(["l-api", "l-late"], {
                add: ["l-docs"],
                kind: "labels",
                remove: ["l-api"],
            })
        ).toEqual(["l-late", "l-docs"]);
    });

    it("does not add a Label the Task already has", () => {
        expect(
            nextLabelIds(["l-docs"], {
                add: ["l-docs"],
                kind: "labels",
                remove: [],
            })
        ).toEqual(["l-docs"]);
    });
});

describe("listCellEditable", () => {
    it.each<ListColumn>([
        "assignee",
        "priority",
        "status",
        "deadline",
        "labels",
        "estimate",
    ])("lets a Manager edit %s", (column) => {
        expect(listCellEditable(column, ROW, EVERY_RIGHT)).toBe(true);
    });

    it.each<ListColumn>([
        "key",
        "title",
        "type",
        "board",
        "author",
        "parent",
        "epic",
        "sprint",
        "created",
        "updated",
    ])("keeps %s read-only", (column) => {
        expect(listCellEditable(column, ROW, EVERY_RIGHT)).toBe(false);
    });

    it("keeps Estimate read-only for a Contributor", () => {
        expect(
            listCellEditable("estimate", ROW, {
                canEdit: true,
                canEstimate: false,
            })
        ).toBe(false);
    });

    it.each<ListColumn>([
        "assignee",
        "priority",
        "status",
        "deadline",
        "labels",
    ])("keeps %s read-only for a Viewer", (column) => {
        expect(
            listCellEditable(column, ROW, {
                canEdit: false,
                canEstimate: false,
            })
        ).toBe(false);
    });

    it("keeps an Epic's Estimate read-only: the List shows none for an Epic", () => {
        expect(
            listCellEditable("estimate", { ...ROW, type: "epic" }, EVERY_RIGHT)
        ).toBe(false);
    });

    it.each<ListColumn>([
        "assignee",
        "priority",
        "status",
        "deadline",
        "labels",
        "estimate",
    ])("keeps %s of an archived Task read-only", (column) => {
        expect(
            listCellEditable(
                column,
                { ...ROW, archivedAt: "2026-12-16T10:00:00.000Z" },
                EVERY_RIGHT
            )
        ).toBe(false);
    });
});

describe("listStatusPickerLoad", () => {
    it.each<{
        columnCount: number;
        expected: ReturnType<typeof listStatusPickerLoad>;
        load: Parameters<typeof listStatusPickerLoad>[0];
        state: string;
    }>([
        {
            columnCount: 0,
            expected: "error",
            load: "error",
            state: "failed, the row's Board with no columns",
        },
        {
            columnCount: 3,
            expected: "error",
            load: "error",
            state: "failed, the row's Board with columns",
        },
        {
            columnCount: 0,
            expected: "loading",
            load: "ready",
            state: "loaded, the row's Board with no columns yet",
        },
        {
            columnCount: 3,
            expected: "ready",
            load: "ready",
            state: "loaded, the row's Board with columns",
        },
    ])(
        "reads the options $state as $expected",
        ({ columnCount, expected, load }) => {
            expect(listStatusPickerLoad(load, columnCount)).toBe(expected);
        }
    );
});
