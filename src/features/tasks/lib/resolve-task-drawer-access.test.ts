import { describe, expect, it } from "vitest";

import type { Task } from "@/entities/task";

import { resolveTaskDrawerAccess } from "@/features/tasks/lib/resolve-task-drawer-access";

const everyRight = {
    canCreateTasks: true,
    canDeleteTasks: true,
    canEditEstimate: true,
    canEditTasks: true,
    canManageBoard: true,
    isSettled: true,
};

function access({
    projectAccess = {},
    subtaskCount = 0,
    task = {},
}: {
    projectAccess?: Partial<typeof everyRight>;
    subtaskCount?: number;
    task?: Partial<Task>;
} = {}) {
    return resolveTaskDrawerAccess({
        projectAccess: { ...everyRight, ...projectAccess },
        subtaskCount,
        task: task as Task,
    });
}

/** The names of what is allowed. */
function allowed(result: ReturnType<typeof access>) {
    return Object.entries(result)
        .filter(([name, value]) => name !== "isArchived" && value)
        .map(([name]) => name)
        .toSorted();
}

describe("resolveTaskDrawerAccess", () => {
    it("allows everything but removing a parent on a Task without one", () => {
        expect(allowed(access())).toEqual([
            "canAddSubtask",
            "canCreateLabels",
            "canCreateTasks",
            "canDelete",
            "canEdit",
            "canManageEpics",
            "canMoveToSprint",
            "canSetEstimate",
            "canSetParent",
        ]);
    });

    it("allows nothing until the Role has loaded", () => {
        expect(
            allowed(access({ projectAccess: { isSettled: false } }))
        ).toEqual([]);
    });

    it("leaves an archived Task only what does not change it", () => {
        const result = access({ task: { archivedAt: "2026-12-01" } });

        expect(result.isArchived).toBe(true);
        expect(allowed(result)).toEqual([
            "canCreateLabels",
            "canDelete",
            "canManageEpics",
            "canMoveToSprint",
        ]);
    });

    it("lets a Subtask leave its parent, not have one or Subtasks of its own", () => {
        expect(access({ task: { parentId: "parent" } })).toMatchObject({
            canAddSubtask: false,
            canRemoveParent: true,
            canSetParent: false,
        });
    });

    it("gives no parent to a Task with Subtasks", () => {
        expect(access({ subtaskCount: 1 })).toMatchObject({
            canAddSubtask: true,
            canSetParent: false,
        });
    });

    it.each([
        {
            denied: ["canAddSubtask", "canEdit", "canSetParent"],
            right: "canEditTasks",
        },
        {
            denied: ["canCreateTasks", "canManageEpics", "canRemoveParent"],
            right: "canCreateTasks",
        },
        { denied: ["canDelete"], right: "canDeleteTasks" },
        { denied: ["canSetEstimate"], right: "canEditEstimate" },
        {
            denied: ["canCreateLabels", "canMoveToSprint"],
            right: "canManageBoard",
        },
    ])("without $right denies $denied", ({ denied, right }) => {
        for (const task of [{}, { parentId: "parent" }]) {
            const full = allowed(access({ task }));
            expect(
                allowed(access({ projectAccess: { [right]: false }, task }))
            ).toEqual(full.filter((name) => !denied.includes(name)));
        }
    });
});
