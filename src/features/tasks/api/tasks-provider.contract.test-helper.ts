import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Task, TaskType } from "@/entities/task";
import type {
    CreateTaskRecordExtras,
    TaskRecordPatch,
} from "@/features/tasks/api/tasks-api";
import type { TasksProvider } from "@/features/tasks/api/tasks-provider";

import { EPIC_RULE_ERROR } from "@/features/tasks/lib/epic-rules";
import {
    PARENT_GATE_ERROR,
    TASK_DONE_ERROR,
} from "@/features/tasks/lib/task-structure";

type NewTask = CreateTaskRecordExtras & {
    boardId?: string;
    projectId?: string;
    sprintId?: string;
    status?: string;
    type?: TaskType;
};

/**
 * What one side gives the contract: its provider and an empty Project whose
 * Boards have the default columns (`todo`, `in_progress`, `in_review`,
 * `done`), owned by the only person of the Team.
 */
type TasksProviderFixture = {
    actorId: string;
    boardId: string;
    cleanup: () => Promise<void>;
    /** Who watches the Task now. */
    fetchWatcherIds: (taskId: string) => Promise<string[]>;
    /** A Label of `projectId`. */
    labelId: string;
    /** A Draft Sprint on `boardId`. */
    openSprintId: string;
    /** Another Project the same person owns. */
    otherProject: { boardId: string; projectId: string };
    projectId: string;
    provider: TasksProvider;
    /** A Repository linked to `projectId`. */
    repositoryId: string;
    /** A second Board of `projectId`. */
    secondBoardId: string;
    /** The person stops watching the Task by hand. */
    unwatch: (taskId: string) => Promise<void>;
};

/**
 * The server rules `guest-tasks.ts` writes again for Guest Mode, as one suite
 * both providers pass: `guest-tasks.contract.test.ts` runs it in the sandbox
 * with `npm test`, `supabase-tasks.integration.test.ts` against a local
 * Supabase with `npm run test:integration`. A rule changed in a migration
 * changes here first; the side left behind goes red.
 *
 * The Tasks of every case share one Project, so a case compares only Tasks it
 * made itself.
 */
export function describeTasksProviderContract(
    side: string,
    createFixture: () => Promise<TasksProviderFixture>
): void {
    describe(`TasksProvider contract: ${side}`, () => {
        let fixture: TasksProviderFixture;
        let provider: TasksProvider;

        beforeAll(async () => {
            fixture = await createFixture();
            provider = fixture.provider;
        });

        afterAll(async () => {
            await fixture?.cleanup();
        });

        function create({
            boardId = fixture.boardId,
            projectId = fixture.projectId,
            sprintId,
            status = "todo",
            type = "task",
            ...extras
        }: NewTask = {}): Promise<Task> {
            return provider.createTaskRecord(
                projectId,
                boardId,
                status,
                `Contract ${type}`,
                type,
                sprintId,
                extras
            );
        }

        /** The Task as the Project list shows it, archived included. */
        async function read(taskId: string): Promise<Task | undefined> {
            const tasks = await provider.fetchProjectTasks(fixture.projectId, {
                includeArchived: true,
            });
            return tasks.find((task) => task.id === taskId);
        }

        function move(taskId: string, status: string): Promise<void> {
            return provider.persistTaskMoves(fixture.boardId, [
                { id: taskId, position: 0, status },
            ]);
        }

        function moveToSecondBoard(taskId: string, targetStatus: string) {
            return provider.moveTaskTreeToBoard({
                subtasks: [],
                targetBoardId: fixture.secondBoardId,
                targetSprintId: null,
                targetStatus,
                taskId,
            });
        }

        async function createBlocked() {
            const blocker = await create();
            const blocked = await create();
            await provider.createTaskLinkRecord(
                blocker.id,
                blocked.id,
                "blocks"
            );
            return { blocked, blocker };
        }

        async function createParent() {
            const parent = await create();
            const subtask = await provider.createSubtaskRecord(
                parent.id,
                "Contract Subtask"
            );
            return { parent, subtask };
        }

        describe("Task keys", () => {
            it("numbers Tasks of every type in one sequence", async () => {
                const first = await create({ type: "task" });
                const start = keyNumber(first);

                const bug = await create({ type: "bug" });
                const story = await create({ type: "story" });
                const epic = await create({ type: "epic" });
                const subtask = await provider.createSubtaskRecord(
                    first.id,
                    "Contract Subtask"
                );

                expect(first.key).toBe(`TASK-${start}`);
                expect(bug.key).toBe(`BUG-${start + 1}`);
                expect(story.key).toBe(`STORY-${start + 2}`);
                expect(epic.key).toBe(`EPIC-${start + 3}`);
                expect(subtask.key).toBe(`TASK-${start + 4}`);
            });

            it("never gives the number of a deleted Task again", async () => {
                const deleted = await create();
                await provider.archiveTaskRecord(deleted.id);
                await provider.deleteTaskRecord(deleted.id);

                const next = await create();

                expect(keyNumber(next)).toBe(keyNumber(deleted) + 1);
            });

            it("numbers each Project on its own", async () => {
                const before = await create();
                await create(fixture.otherProject);
                const after = await create();

                expect(keyNumber(after)).toBe(keyNumber(before) + 1);
            });

            it("keeps the key when the type changes", async () => {
                const task = await create({ type: "task" });

                await provider.updateTaskDetails(task.id, { task_type: "bug" });

                expect(await read(task.id)).toMatchObject({
                    key: task.key,
                    type: "bug",
                });
            });
        });

        describe("Epic rules", () => {
            it("refuses an Epic in an Epic", async () => {
                const epic = await create({ type: "epic" });
                const other = await create({ type: "epic" });

                await expectRefusal(
                    provider.updateTaskDetails(other.id, { epic_id: epic.id }),
                    EPIC_RULE_ERROR.epic_in_epic
                );
            });

            it("refuses to create an Epic in a Sprint", async () => {
                await expectRefusal(
                    create({ sprintId: fixture.openSprintId, type: "epic" }),
                    EPIC_RULE_ERROR.epic_in_sprint
                );
            });

            it("refuses to convert a Task in a Sprint to an Epic", async () => {
                const task = await create({ sprintId: fixture.openSprintId });

                await expectRefusal(
                    provider.updateTaskDetails(task.id, { task_type: "epic" }),
                    EPIC_RULE_ERROR.epic_in_sprint
                );
            });

            it("refuses a new Subtask under an Epic", async () => {
                const epic = await create({ type: "epic" });

                await expectRefusal(
                    provider.createSubtaskRecord(epic.id, "Contract Subtask"),
                    EPIC_RULE_ERROR.epic_subtasks
                );
            });

            it("refuses to link a Task as a Subtask of an Epic", async () => {
                const epic = await create({ type: "epic" });
                const task = await create();

                await expectRefusal(
                    provider.setTaskParent(task.id, epic.id),
                    EPIC_RULE_ERROR.epic_subtasks
                );
            });

            it("refuses to link an Epic as a Subtask", async () => {
                const epic = await create({ type: "epic" });
                const task = await create();

                await expectRefusal(
                    provider.setTaskParent(epic.id, task.id),
                    EPIC_RULE_ERROR.epic_is_subtask
                );
            });

            it("refuses to convert a Parent Task to an Epic", async () => {
                const parent = await create();
                await provider.createSubtaskRecord(
                    parent.id,
                    "Contract Subtask"
                );

                await expectRefusal(
                    provider.updateTaskDetails(parent.id, {
                        task_type: "epic",
                    }),
                    EPIC_RULE_ERROR.parent_becomes_epic
                );
            });

            it("refuses to convert an Epic that has Tasks", async () => {
                const epic = await create({ type: "epic" });
                await create({ epicId: epic.id });

                await expectRefusal(
                    provider.updateTaskDetails(epic.id, { task_type: "story" }),
                    EPIC_RULE_ERROR.epic_has_members
                );
            });

            it("refuses a Subtask its own Epic", async () => {
                const epic = await create({ type: "epic" });
                const parent = await create();
                const subtask = await provider.createSubtaskRecord(
                    parent.id,
                    "Contract Subtask"
                );

                await expectRefusal(
                    provider.updateTaskDetails(subtask.id, {
                        epic_id: epic.id,
                    }),
                    EPIC_RULE_ERROR.subtask_epic
                );
            });

            it("refuses a Task that is not an Epic as the Epic", async () => {
                const story = await create({ type: "story" });

                await expectRefusal(
                    create({ epicId: story.id }),
                    EPIC_RULE_ERROR.not_an_epic
                );
            });

            it("refuses an Epic of another Project", async () => {
                const epic = await create({
                    ...fixture.otherProject,
                    type: "epic",
                });

                await expectRefusal(
                    create({ epicId: epic.id }),
                    EPIC_RULE_ERROR.different_project
                );
            });

            it("refuses an archived Epic", async () => {
                const epic = await create({ type: "epic" });
                await provider.archiveTaskRecord(epic.id);

                await expectRefusal(
                    create({ epicId: epic.id }),
                    EPIC_RULE_ERROR.archived_epic
                );
            });

            it("takes a Task that becomes an Epic out of its Epic and clears its Estimate", async () => {
                const epic = await create({ type: "epic" });
                const story = await create({ epicId: epic.id, type: "story" });
                await provider.updateTaskDetails(story.id, { estimate: 5 });

                await provider.updateTaskDetails(story.id, {
                    task_type: "epic",
                });

                const converted = await read(story.id);
                expect(converted?.type).toBe("epic");
                expect(converted?.epicId).toBeUndefined();
                expect(converted?.estimate).toBeUndefined();
            });

            it("clears the colour of an Epic that becomes a Task", async () => {
                const epic = await create({ epicColor: "teal", type: "epic" });
                expect(epic.epicColor).toBe("teal");

                await provider.updateTaskDetails(epic.id, {
                    task_type: "task",
                });

                const converted = await read(epic.id);
                expect(converted?.type).toBe("task");
                expect(converted?.epicColor).toBeUndefined();
            });

            it("takes a Task that becomes a Subtask out of its Epic", async () => {
                const epic = await create({ type: "epic" });
                const parent = await create();
                const task = await create({ epicId: epic.id });

                const linked = await provider.setTaskParent(task.id, parent.id);

                expect(linked.parentId).toBe(parent.id);
                expect(linked.epicId).toBeUndefined();
            });

            it("keeps the Tasks of a deleted Epic, without an Epic", async () => {
                const epic = await create({ type: "epic" });
                const task = await create({ epicId: epic.id });
                await provider.archiveTaskRecord(epic.id);

                await provider.deleteTaskRecord(epic.id);

                expect(await read(epic.id)).toBeUndefined();
                const kept = await read(task.id);
                expect(kept?.key).toBe(task.key);
                expect(kept?.epicId).toBeUndefined();
            });
        });

        describe("Done gate", () => {
            /** Every write of the provider that can put a Task in Done. */
            const writes: Array<[string, (taskId: string) => Promise<void>]> = [
                ["persistTaskMoves", (taskId) => move(taskId, "done")],
                [
                    "updateTaskRecord",
                    (taskId) =>
                        provider.updateTaskRecord(taskId, { status: "done" }),
                ],
                [
                    "updateTaskDetails",
                    (taskId) =>
                        provider.updateTaskDetails(taskId, { status: "done" }),
                ],
                [
                    "moveTaskTreeToBoard",
                    (taskId) => moveToSecondBoard(taskId, "done"),
                ],
            ];

            it.each(writes)(
                "%s refuses a Task with an open blocker",
                async (_name, enterDone) => {
                    const { blocked } = await createBlocked();

                    await expectRefusal(
                        enterDone(blocked.id),
                        TASK_DONE_ERROR.open_blocker
                    );
                    expect(await read(blocked.id)).toMatchObject({
                        boardId: fixture.boardId,
                        status: "todo",
                    });
                }
            );

            // moveTaskTreeToBoard takes the Subtasks along, so it has no such
            // case: a list without them is refused before the gate.
            it.each(writes.slice(0, 3))(
                "%s refuses a Parent Task with a Subtask not Done",
                async (_name, enterDone) => {
                    const { parent } = await createParent();

                    await expectRefusal(
                        enterDone(parent.id),
                        TASK_DONE_ERROR.incomplete_subtasks
                    );
                    expect(await read(parent.id)).toMatchObject({
                        status: "todo",
                    });
                }
            );

            it.each(writes)(
                "%s puts a Task with nothing in the way in Done",
                async (_name, enterDone) => {
                    const task = await create();

                    await enterDone(task.id);

                    expect(await read(task.id)).toMatchObject({
                        status: "done",
                    });
                }
            );

            it("lets a Task in once its blocker is Done", async () => {
                const { blocked, blocker } = await createBlocked();
                await move(blocker.id, "done");

                await move(blocked.id, "done");

                expect(await read(blocked.id)).toMatchObject({
                    status: "done",
                });
            });

            it("lets a Task in once its blocker is archived", async () => {
                const { blocked, blocker } = await createBlocked();
                await provider.archiveTaskRecord(blocker.id);

                await move(blocked.id, "done");

                expect(await read(blocked.id)).toMatchObject({
                    status: "done",
                });
            });

            it("lets a Parent Task in once its Subtask is Done", async () => {
                const { parent, subtask } = await createParent();
                await move(subtask.id, "done");

                await move(parent.id, "done");

                expect(await read(parent.id)).toMatchObject({ status: "done" });
            });

            it("lets a Parent Task in once its Subtask is archived", async () => {
                const { parent, subtask } = await createParent();
                await provider.archiveTaskRecord(subtask.id);

                await move(parent.id, "done");

                expect(await read(parent.id)).toMatchObject({ status: "done" });
            });

            it("does not gate a column that is not Done", async () => {
                const { blocked } = await createBlocked();

                await move(blocked.id, "in_progress");

                expect(await read(blocked.id)).toMatchObject({
                    status: "in_progress",
                });
            });

            it("lets a Task already in Done, blocked since, move to Done of another Board", async () => {
                const blocker = await create();
                const task = await create({ status: "done" });
                await provider.createTaskLinkRecord(
                    blocker.id,
                    task.id,
                    "blocks"
                );

                await moveToSecondBoard(task.id, "done");

                expect(await read(task.id)).toMatchObject({
                    boardId: fixture.secondBoardId,
                    status: "done",
                });
            });
        });

        describe("Watch enrollment", () => {
            it("enrolls the Author of a new Task", async () => {
                const task = await create({ assigneeId: null });

                expect(await fixture.fetchWatcherIds(task.id)).toEqual([
                    fixture.actorId,
                ]);
            });

            it("enrolls the Author of a new Subtask", async () => {
                const parent = await create();
                const subtask = await provider.createSubtaskRecord(
                    parent.id,
                    "Contract Subtask"
                );

                expect(await fixture.fetchWatcherIds(subtask.id)).toEqual([
                    fixture.actorId,
                ]);
            });

            it("enrolls the Author once when they are the Assignee too", async () => {
                const task = await create({ assigneeId: fixture.actorId });

                expect(await fixture.fetchWatcherIds(task.id)).toEqual([
                    fixture.actorId,
                ]);
            });

            it("enrolls a person who becomes the Assignee after they stopped watching", async () => {
                const task = await create({ assigneeId: null });
                await fixture.unwatch(task.id);
                expect(await fixture.fetchWatcherIds(task.id)).toEqual([]);

                await provider.updateTaskDetails(task.id, {
                    assignee_id: fixture.actorId,
                });

                expect(await fixture.fetchWatcherIds(task.id)).toEqual([
                    fixture.actorId,
                ]);
            });

            it("keeps a person who stopped watching out when other fields change", async () => {
                const task = await create({ assigneeId: fixture.actorId });
                await fixture.unwatch(task.id);

                await provider.updateTaskDetails(task.id, {
                    assignee_id: fixture.actorId,
                    title: "Contract title",
                });

                expect(await fixture.fetchWatcherIds(task.id)).toEqual([]);
            });

            it("keeps the Watch of a person who is no longer Author or Assignee", async () => {
                const task = await create({ assigneeId: fixture.actorId });

                await provider.updateTaskDetails(task.id, {
                    assignee_id: null,
                    author_id: null,
                });

                expect(await fixture.fetchWatcherIds(task.id)).toEqual([
                    fixture.actorId,
                ]);
            });
        });

        describe("Archive and delete", () => {
            it("refuses to delete a Task that is not archived", async () => {
                const task = await create();

                await expectRefusal(
                    provider.deleteTaskRecord(task.id),
                    "Archive the task before deleting"
                );
                expect(await read(task.id)).toMatchObject({ key: task.key });
            });

            it("refuses to archive a Parent Task with an active Subtask", async () => {
                const parent = await create();
                await provider.createSubtaskRecord(
                    parent.id,
                    "Contract Subtask"
                );

                await expectRefusal(
                    provider.archiveTaskRecord(parent.id),
                    PARENT_GATE_ERROR.active_subtasks
                );
            });

            it.each<[string, () => TaskRecordPatch]>([
                ["title", () => ({ title: "Contract title" })],
                ["description", () => ({ description: "<p>Contract</p>" })],
                ["priority", () => ({ priority: "urgent" })],
                ["deadline", () => ({ deadline: "2026-12-31" })],
                ["assignee_id", () => ({ assignee_id: null })],
                ["author_id", () => ({ author_id: null })],
                ["task_type", () => ({ task_type: "bug" })],
                ["board_id", () => ({ board_id: fixture.secondBoardId })],
                [
                    "branch_name",
                    () => ({
                        branch_name: "contract",
                        repository_id: fixture.repositoryId,
                    }),
                ],
            ])(
                "refuses a new %s for an archived Task",
                async (_name, patch) => {
                    const task = await create({ assigneeId: fixture.actorId });
                    await provider.archiveTaskRecord(task.id);
                    const archived = await read(task.id);

                    await expectRefusal(
                        provider.updateTaskDetails(task.id, patch()),
                        EPIC_RULE_ERROR.archived_task
                    );
                    expect(await read(task.id)).toEqual(archived);
                }
            );

            it("refuses to add a Label to an archived Task", async () => {
                const task = await create();
                await provider.archiveTaskRecord(task.id);

                await expectRefusal(
                    provider.updateTaskDetails(task.id, {}, [fixture.labelId]),
                    EPIC_RULE_ERROR.archived_task
                );
                expect(await provider.fetchTaskLabelIds(task.id)).toEqual([]);
            });

            it("refuses to clear the Labels of an archived Task", async () => {
                const task = await create();
                await provider.updateTaskDetails(task.id, {}, [
                    fixture.labelId,
                ]);
                await provider.archiveTaskRecord(task.id);

                await expectRefusal(
                    provider.updateTaskDetails(task.id, {}, []),
                    EPIC_RULE_ERROR.archived_task
                );
                expect(await provider.fetchTaskLabelIds(task.id)).toEqual([
                    fixture.labelId,
                ]);
            });

            it("takes an archived Task out of its Sprint, and restores it to the Backlog", async () => {
                const task = await create({ sprintId: fixture.openSprintId });
                expect(task.sprintId).toBe(fixture.openSprintId);

                await provider.archiveTaskRecord(task.id);
                const archived = await read(task.id);
                expect(archived?.archivedAt).toBeDefined();
                expect(archived?.sprintId).toBeUndefined();

                await provider.restoreTaskRecord(task.id, fixture.boardId);
                const restored = await read(task.id);
                expect(restored?.archivedAt).toBeUndefined();
                expect(restored?.sprintId).toBeUndefined();
            });
        });
    });
}

/** A PostgREST error is not always an `Error`, so only the text counts. */
async function expectRefusal(
    write: Promise<unknown>,
    message: string
): Promise<void> {
    await expect(write).rejects.toMatchObject({ message });
}

function keyNumber(task: Task): number {
    return Number(task.key.split("-")[1]);
}
