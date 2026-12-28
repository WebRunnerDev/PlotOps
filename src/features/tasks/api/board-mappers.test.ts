import { describe, expect, it } from "vitest";

import type { DatabaseBoardTask, DatabaseTeamTask } from "./board-mappers";

import {
    mapDatabaseBoardTask,
    mapDatabaseTaskDetails,
    mapDatabaseTeamTask,
    openBlockerIdsByTask,
    parentIdsMissingFromRows,
    teamTaskColumnKey,
    withResolvedParentKeys,
} from "./board-mappers";

function databaseTask(
    overrides: Partial<DatabaseBoardTask> = {}
): DatabaseBoardTask {
    return {
        archived_at: null,
        archived_by: null,
        archived_by_profile: null,
        assignee: null,
        assignee_id: null,
        author: null,
        author_id: null,
        board_id: "board",
        created_at: "2026-07-15T12:00:00.000Z",
        deadline: null,
        epic_color: null,
        epic_id: null,
        estimate: null,
        git_links: [],
        id: "task-1",
        linked_commit_sha: null,
        parent: null,
        parent_id: null,
        position: 0,
        priority: null,
        project_id: "project",
        sprint_id: null,
        sprint_position: null,
        status: "todo",
        task_key: "TASK-1",
        task_labels: [],
        task_type: "task",
        title: "Sample",
        ...overrides,
    };
}

describe("mapDatabaseBoardTask", () => {
    it("maps Git links per Repository and keeps the first as branch / PR", () => {
        const task = mapDatabaseBoardTask(
            databaseTask({
                git_links: [
                    {
                        branch_name: "feature/TASK-1-api",
                        created_at: "2026-08-02T00:00:00.000Z",
                        id: "link-api",
                        pr_number: 12,
                        pr_state: "merged",
                        pr_url: "https://github.com/o/api/pull/12",
                        repository_id: "repo-api",
                    },
                    {
                        branch_name: "feature/TASK-1-web",
                        created_at: "2026-08-01T00:00:00.000Z",
                        id: "link-web",
                        pr_number: 12,
                        pr_state: "open",
                        pr_url: "https://github.com/o/web/pull/12",
                        repository_id: "repo-web",
                    },
                ],
            })
        );

        expect(task.gitLinks?.map((link) => link.repositoryId)).toEqual([
            "repo-web",
            "repo-api",
        ]);
        expect(task.gitLinks?.map((link) => link.id)).toEqual([
            "link-web",
            "link-api",
        ]);
        expect(task.branchName).toBe("feature/TASK-1-web");
        expect(task.pr).toEqual({
            number: 12,
            state: "open",
            url: "https://github.com/o/web/pull/12",
        });
    });

    it("leaves branch / PR unset without Git links", () => {
        const task = mapDatabaseBoardTask(databaseTask({ git_links: [] }));

        expect(task.gitLinks).toBeUndefined();
        expect(task.branchName).toBeUndefined();
        expect(task.pr).toBeUndefined();
    });

    it("maps created_at onto Task createdAt for Board sort", () => {
        const task = mapDatabaseBoardTask(
            databaseTask({ created_at: "2026-08-01T09:30:00.000Z" })
        );

        expect(task.createdAt).toBe("2026-08-01T09:30:00.000Z");
    });

    it("maps Fibonacci estimate and omits null as unestimated", () => {
        expect(
            mapDatabaseBoardTask(databaseTask({ estimate: 5 })).estimate
        ).toBe(5);
        expect(
            mapDatabaseBoardTask(databaseTask({ estimate: null })).estimate
        ).toBeUndefined();
    });

    it("maps Parent id and key when the Task is a Subtask", () => {
        const task = mapDatabaseBoardTask(
            databaseTask({
                parent: { epic_id: null, task_key: "FEAT-1" },
                parent_id: "parent-1",
            })
        );

        expect(task.parentId).toBe("parent-1");
        expect(task.parentKey).toBe("FEAT-1");
        expect(mapDatabaseBoardTask(databaseTask()).parentId).toBeUndefined();
    });

    it("resolves Parent keys from sibling rows without a PostgREST self-embed", () => {
        const parent = databaseTask({
            id: "parent-1",
            task_key: "FEAT-1",
        });
        const child = databaseTask({
            id: "child-1",
            parent_id: "parent-1",
            task_key: "FEAT-2",
        });
        const otherBoardParent = databaseTask({
            id: "child-2",
            parent_id: "parent-elsewhere",
            task_key: "FEAT-3",
        });

        expect(parentIdsMissingFromRows([parent, child])).toEqual([]);
        expect(parentIdsMissingFromRows([otherBoardParent])).toEqual([
            "parent-elsewhere",
        ]);

        const mapped = withResolvedParentKeys([parent, child]).map((row) =>
            mapDatabaseBoardTask(row)
        );
        expect(mapped[1]?.parentKey).toBe("FEAT-1");

        const [mappedOther] = withResolvedParentKeys(
            [otherBoardParent],
            [{ id: "parent-elsewhere", task_key: "OPS-9" }]
        ).map((row) => mapDatabaseBoardTask(row));
        expect(mappedOther?.parentKey).toBe("OPS-9");
    });

    it("maps the light list row: no Description, no Task Links (#426)", () => {
        const task = mapDatabaseBoardTask(databaseTask());

        expect(task).not.toHaveProperty("description");
        expect(task).not.toHaveProperty("relatedTasks");
        expect(task.blockerIds).toBeUndefined();
        expect(task.hasOpenBlocker).toBe(false);
    });

    it("takes open blockers from the blockers lookup, not from the row", () => {
        const task = mapDatabaseBoardTask(databaseTask(), ["task-9"]);

        expect(task.blockerIds).toEqual(["task-9"]);
        expect(task.hasOpenBlocker).toBe(true);
    });
});

describe("openBlockerIdsByTask", () => {
    it("groups blocks links by the blocked Task and skips archived blockers", () => {
        const blockers = openBlockerIdsByTask([
            {
                source: { archived_at: null, column: null },
                source_task_id: "blocker-1",
                target_task_id: "task-1",
            },
            {
                source: { archived_at: null, column: null },
                source_task_id: "blocker-2",
                target_task_id: "task-1",
            },
            {
                source: {
                    archived_at: "2026-11-01T00:00:00.000Z",
                    column: null,
                },
                source_task_id: "archived-blocker",
                target_task_id: "task-2",
            },
        ]);

        expect(blockers.get("task-1")).toEqual(["blocker-1", "blocker-2"]);
        expect(blockers.has("task-2")).toBe(false);
    });

    it("skips a blocker in a Done column, as has_open_blocker does (BUG-299)", () => {
        const blockers = openBlockerIdsByTask([
            {
                source: { archived_at: null, column: { is_done: true } },
                source_task_id: "done-blocker",
                target_task_id: "task-1",
            },
            {
                source: { archived_at: null, column: { is_done: false } },
                source_task_id: "open-blocker",
                target_task_id: "task-1",
            },
            {
                source: { archived_at: null, column: null },
                source_task_id: "unread-column",
                target_task_id: "task-1",
            },
        ]);

        expect(blockers.get("task-1")).toEqual([
            "open-blocker",
            "unread-column",
        ]);
    });
});

describe("mapDatabaseTaskDetails", () => {
    it("maps the Description and relates to peers from both directions", () => {
        const details = mapDatabaseTaskDetails({
            description: "<p>Body</p>",
            id: "task-1",
            incoming_links: [
                {
                    id: "link-in",
                    kind: "relates_to",
                    source: {
                        archived_at: null,
                        board_id: "board-2",
                        id: "task-0",
                        status: "todo",
                        task_key: "FEAT-1",
                        title: "Incoming peer",
                    },
                },
            ],
            outgoing_links: [
                {
                    id: "link-out",
                    kind: "relates_to",
                    target: {
                        archived_at: null,
                        board_id: "board-2",
                        id: "task-2",
                        status: "todo",
                        task_key: "FEAT-2",
                        title: "Outgoing peer",
                    },
                },
            ],
        });

        expect(details.id).toBe("task-1");
        expect(details.description).toBe("<p>Body</p>");
        expect(details.relatedTasks).toEqual([
            {
                direction: "outgoing",
                id: "link-out",
                kind: "relates_to",
                otherBoardId: "board-2",
                otherId: "task-2",
                otherKey: "FEAT-2",
                otherStatus: "todo",
                otherTitle: "Outgoing peer",
            },
            {
                direction: "incoming",
                id: "link-in",
                kind: "relates_to",
                otherBoardId: "board-2",
                otherId: "task-0",
                otherKey: "FEAT-1",
                otherStatus: "todo",
                otherTitle: "Incoming peer",
            },
        ]);
    });

    it("maps blocks peers and leaves an empty Description unset", () => {
        const details = mapDatabaseTaskDetails({
            description: null,
            id: "task-1",
            incoming_links: [
                {
                    id: "link-block",
                    kind: "blocks",
                    source: {
                        archived_at: null,
                        board_id: "board-2",
                        id: "task-9",
                        status: "todo",
                        task_key: "TASK-9",
                        title: "Blocker",
                    },
                },
            ],
            outgoing_links: [],
        });

        expect(details.description).toBeUndefined();
        expect(details.relatedTasks).toEqual([
            {
                direction: "incoming",
                id: "link-block",
                kind: "blocks",
                otherBoardId: "board-2",
                otherId: "task-9",
                otherKey: "TASK-9",
                otherStatus: "todo",
                otherTitle: "Blocker",
            },
        ]);
    });
});

describe("mapDatabaseTeamTask", () => {
    const row = {
        assignee: {
            avatar_url: null,
            first_name: "Mira",
            id: "user-1",
            last_name: "Stone",
            username: "mira",
        },
        board: { name: "Core" },
        board_id: "board-1",
        created_at: "2026-07-15T12:00:00.000Z",
        deadline: "2026-08-01",
        id: "task-1",
        priority: "high",
        project: { name: "Apollo" },
        project_id: "project-1",
        status: "done",
        task_key: "BUG-4",
        task_type: "bug",
        title: "Fix login",
    } satisfies DatabaseTeamTask;

    it("resolves the column by Board, since column ids repeat across Boards", () => {
        const columns = new Map([
            [
                teamTaskColumnKey("board-1", "done"),
                {
                    boardId: "board-1",
                    id: "done",
                    isDone: true,
                    name: "Shipped",
                },
            ],
            [
                teamTaskColumnKey("board-2", "done"),
                {
                    boardId: "board-2",
                    id: "done",
                    isDone: false,
                    name: "Review",
                },
            ],
        ]);

        expect(mapDatabaseTeamTask(row, columns)).toEqual({
            assignee: {
                avatarUrl: undefined,
                id: "user-1",
                name: "Mira Stone",
            },
            boardId: "board-1",
            boardName: "Core",
            createdAt: "2026-07-15T12:00:00.000Z",
            deadline: "2026-08-01",
            id: "task-1",
            isDone: true,
            key: "BUG-4",
            priority: "high",
            projectId: "project-1",
            projectName: "Apollo",
            status: "done",
            statusName: "Shipped",
            title: "Fix login",
            type: "bug",
        });
    });

    it("keeps the raw status and stays open when the column is gone", () => {
        const task = mapDatabaseTeamTask(row, new Map());

        expect(task.statusName).toBe("done");
        expect(task.isDone).toBe(false);
    });
});
