import type { TFunction } from "i18next";

import { describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";

import { buildTaskCopyMetadataSections } from "@/features/tasks/lib/build-task-copy-metadata-sections";
import {
    DEFAULT_COPY_METADATA_FIELDS,
    TASK_COPY_METADATA_FIELDS,
    type TaskCopyMetadataField,
} from "@/features/tasks/model/task-drawer-preferences-store";

const t = ((key: string, options?: { count: number }) =>
    options ? `${key} ${options.count}` : key) as unknown as TFunction<"board">;

const filled = {
    assignee: { id: "a", name: "Ann" },
    author: { id: "b", name: "Bob" },
    estimate: 3,
    id: "task",
    key: "TASK-1",
    priority: "high",
    title: "Task",
} as Task;

const child = (id: string, fields: Partial<Task> = {}) =>
    ({
        id,
        key: id,
        parentId: "task",
        title: `Title ${id}`,
        ...fields,
    }) as Task;

function sections(
    fields: TaskCopyMetadataField[],
    options: Partial<Parameters<typeof buildTaskCopyMetadataSections>[0]> = {}
) {
    return buildTaskCopyMetadataSections({
        boardName: "Main",
        copyMetadataFields: {
            ...DEFAULT_COPY_METADATA_FIELDS,
            ...Object.fromEntries(fields.map((field) => [field, true])),
        },
        labelNames: ["Backend", "Docs"],
        projectTasks: [],
        relatedTasks: [],
        sprintName: "Alpha",
        statusName: "To Do",
        t,
        task: filled,
        ...options,
    });
}

describe("buildTaskCopyMetadataSections", () => {
    it("adds nothing when no field is chosen", () => {
        expect(sections([])).toEqual([]);
    });

    it("keeps the order of the settings whatever was chosen first", () => {
        expect(
            sections([...TASK_COPY_METADATA_FIELDS].toReversed()).map(
                (section) => section.name
            )
        ).toEqual(TASK_COPY_METADATA_FIELDS.map((field) => `fields.${field}`));
    });

    it.each([
        { field: "status", value: "To Do" },
        { field: "board", value: "Main" },
        { field: "priority", value: "priority.high" },
        { field: "estimate", value: "estimate.points 3" },
        { field: "author", value: "Bob" },
        { field: "assignee", value: "Ann" },
        { field: "labels", value: "Backend, Docs" },
        { field: "sprint", value: "Alpha" },
    ] as const)("copies $field", ({ field, value }) => {
        expect(sections([field])).toEqual([{ name: `fields.${field}`, value }]);
    });

    it.each([
        { field: "priority", value: "priority.none" },
        { field: "estimate", value: "estimate.none" },
        { field: "deadline", value: "" },
        { field: "author", value: "fields.memberNone" },
        { field: "assignee", value: "fields.memberNone" },
        { field: "sprint", value: "sprints.backlog" },
    ] as const)("says what an empty $field is", ({ field, value }) => {
        expect(
            sections([field], {
                sprintName: undefined,
                task: { id: "task" } as Task,
            })
        ).toEqual([{ name: `fields.${field}`, value }]);
    });

    it("lists the Task's Subtasks without archived ones", () => {
        const [section] = sections(["subtasks"], {
            projectTasks: [
                child("TASK-2"),
                child("TASK-3", { archivedAt: "2026-12-01" }),
                child("TASK-4", { parentId: "other" }),
            ],
        });

        expect(section?.value).toBe("TASK-2 Title TASK-2");
    });
});
