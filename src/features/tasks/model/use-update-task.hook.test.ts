import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { TaskDetails } from "@/entities/task";

import { taskKeys } from "@/entities/task";
import { notificationsKeys } from "@/features/notifications";
import { EPIC_RULE_ERROR } from "@/features/tasks/lib/epic-rules";
import {
    PARENT_GATE_ERROR,
    TASK_DONE_ERROR,
} from "@/features/tasks/lib/task-structure";

import {
    deferred,
    mountBoardTasks,
    PROJECT_ID,
    provider,
    REFRESH_MS,
    settle,
    setUpBoardTasksTest,
    task,
    tearDownBoardTasksTest,
    toastError,
} from "./board-tasks.test-helper";
import { activityKey } from "./use-task-activity";

beforeEach(setUpBoardTasksTest);
afterEach(tearDownBoardTasksTest);

const person = { id: "person", name: "Person" };
const nextPerson = { id: "next", name: "Next" };
const pr = { number: 7, state: "open", url: "https://example.test/7" } as const;

/** A write that never answers: only the optimistic edit shows. */
const neverSaved = () =>
    provider.updateTaskDetails.mockReturnValue(deferred<void>().promise);

describe("updateTaskDetails", () => {
    const full = task("a", {
        assignee: person,
        author: person,
        branchName: "old",
        deadline: "2026-12-31",
        epicId: "epic",
        estimate: 3,
        labelIds: ["label"],
        linkedCommitSha: "abc",
        pr,
        priority: "low",
    });

    it.each([
        ["title", { title: "New" }, { title: "New" }],
        ["type", { type: "bug" }, { task_type: "bug" }],
        ["priority", { priority: "high" }, { priority: "high" }],
        ["estimate", { estimate: 5 }, { estimate: 5 }],
        ["deadline", { deadline: "2027-01-01" }, { deadline: "2027-01-01" }],
        ["epicId", { epicId: "epic-2" }, { epic_id: "epic-2" }],
        ["assignee", { assignee: nextPerson }, { assignee_id: "next" }],
        ["author", { author: nextPerson }, { author_id: "next" }],
        [
            "linkedCommitSha",
            { linkedCommitSha: "def" },
            { linked_commit_sha: "def" },
        ],
    ] as const)(
        "sets %s on that Task only, at once, and saves it",
        async (_field, details, patch) => {
            const board = await mountBoardTasks({ tasks: [full, task("b")] });
            const other = board.cached("b");
            neverSaved();
            act(() => board.api.updateTaskDetails("a", details));

            expect(board.cached("a")).toEqual({ ...full, ...details });
            expect(board.cached("b")).toBe(other);
            await settle();
            expect(provider.updateTaskDetails.mock.calls).toEqual([
                ["a", patch, undefined],
            ]);
        }
    );

    it.each([
        ["priority", { priority: null }, { priority: null }],
        ["estimate", { estimate: null }, { estimate: null }],
        ["deadline", { deadline: null }, { deadline: null }],
        ["epicId", { epicId: null }, { epic_id: null }],
        ["assignee", { assignee: null }, { assignee_id: null }],
        ["author", { author: null }, { author_id: null }],
        [
            "linkedCommitSha",
            { linkedCommitSha: null },
            { linked_commit_sha: null },
        ],
        ["branchName", { branchName: null }, { branch_name: null }],
        ["pr", { pr: null }, { pr_number: null, pr_state: null, pr_url: null }],
    ] as const)(
        "clears %s with null, at once, and saves it",
        async (field, details, patch) => {
            const board = await mountBoardTasks({ tasks: [full] });
            neverSaved();
            act(() => board.api.updateTaskDetails("a", details));

            expect(board.cached("a")?.[field]).toBeUndefined();
            await settle();
            expect(provider.updateTaskDetails.mock.calls).toEqual([
                ["a", patch, undefined],
            ]);
        }
    );

    it("saves a branch and PR to the Git link it names", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        neverSaved();
        act(() =>
            board.api.updateTaskDetails("a", {
                branchName: "feat/a",
                gitLink: { linkId: "link", repositoryId: "repository" },
                pr,
            })
        );

        expect(board.cached("a")?.gitLinks).toEqual([
            expect.objectContaining({
                branchName: "feat/a",
                id: "link",
                pr,
                repositoryId: "repository",
            }),
        ]);
        await settle();
        expect(provider.updateTaskDetails.mock.calls).toEqual([
            [
                "a",
                {
                    branch_name: "feat/a",
                    git_link_id: "link",
                    pr_number: 7,
                    pr_state: "open",
                    pr_url: pr.url,
                    repository_id: "repository",
                },
                undefined,
            ],
        ]);
    });

    it("names no Git link when neither its branch nor its PR changes", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        act(() =>
            board.api.updateTaskDetails("a", {
                gitLink: { linkId: "link", repositoryId: "repository" },
                title: "New",
            })
        );
        await settle();

        expect(provider.updateTaskDetails.mock.calls).toEqual([
            ["a", { title: "New" }, undefined],
        ]);
    });

    it.each([
        ["a list", ["next"], ["next"], ["next"]],
        ["null", null, [], undefined],
        ["an empty list", [], [], undefined],
    ])("replaces the Labels with %s", async (_name, labelIds, saved, shown) => {
        const board = await mountBoardTasks({ tasks: [full] });
        neverSaved();
        act(() => board.api.updateTaskDetails("a", { labelIds }));

        expect(board.cached("a")?.labelIds).toEqual(shown);
        await settle();
        expect(provider.updateTaskDetails.mock.calls).toEqual([
            ["a", {}, saved],
        ]);
    });

    it("drops the Epic and Estimate of a Task that becomes an Epic", async () => {
        const board = await mountBoardTasks({ tasks: [full] });
        neverSaved();
        act(() =>
            board.api.updateTaskDetails("a", {
                epicColor: "teal",
                estimate: 8,
                type: "epic",
            })
        );

        expect(board.cached("a")).toMatchObject({
            epicColor: "teal",
            epicId: undefined,
            estimate: undefined,
            type: "epic",
        });
    });

    it("drops the colour of an Epic that becomes a Task", async () => {
        const board = await mountBoardTasks({
            tasks: [task("a", { epicColor: "teal", type: "epic" })],
        });
        neverSaved();
        act(() => board.api.updateTaskDetails("a", { type: "task" }));

        expect(board.cached("a")?.epicColor).toBeUndefined();
    });

    it("resets an Epic's colour with null", async () => {
        const board = await mountBoardTasks({
            tasks: [task("a", { epicColor: "teal", type: "epic" })],
        });
        neverSaved();
        act(() => board.api.updateTaskDetails("a", { epicColor: null }));

        expect(board.cached("a")?.epicColor).toBeUndefined();
        await settle();
        expect(provider.updateTaskDetails.mock.calls).toEqual([
            ["a", { epic_color: null }, undefined],
        ]);
    });

    it("shows a Description in the drawer's details, not in the Board's list", async () => {
        const detailsKey = taskKeys.details(PROJECT_ID, "a");
        const board = await mountBoardTasks({ tasks: [task("a")] });
        board.client.setQueryData(detailsKey, { description: "Old" });
        neverSaved();
        act(() => board.api.updateTaskDetails("a", { description: "New" }));

        expect(
            board.client.getQueryData<TaskDetails>(detailsKey)?.description
        ).toBe("New");
        expect(board.cached("a")).not.toHaveProperty("description");
        await settle();
        expect(provider.updateTaskDetails.mock.calls).toEqual([
            ["a", { description: "New" }, undefined],
        ]);
    });

    it("takes back only the refused edit, with a toast", async () => {
        const answer = deferred<void>();
        const board = await mountBoardTasks({ tasks: [full] });
        neverSaved();
        provider.updateTaskDetails.mockReturnValueOnce(answer.promise);
        act(() => board.api.updateTaskDetails("a", { title: "Refused" }));
        act(() => board.api.updateTaskDetails("a", { priority: "high" }));
        answer.reject(new Error("refused"));
        await settle();

        expect(board.cached("a")).toMatchObject({
            priority: "high",
            title: full.title,
        });
        expect(toastError).toHaveBeenCalledExactlyOnceWith(
            "Failed to update task"
        );
    });

    it("takes back the Task's fields refused along with its Description", async () => {
        const detailsKey = taskKeys.details(PROJECT_ID, "a");
        const board = await mountBoardTasks({ tasks: [full] });
        board.client.setQueryData(detailsKey, { description: "Old" });
        provider.updateTaskDetails.mockRejectedValue(new Error("refused"));
        act(() =>
            board.api.updateTaskDetails("a", {
                description: "New",
                title: "Refused",
            })
        );
        await settle();

        expect(board.cached("a")?.title).toBe(full.title);
        // The saved Description is read back, not restored from a snapshot.
        expect(board.client.getQueryState(detailsKey)?.isInvalidated).toBe(
            true
        );
    });

    it("says which Epic rule refused the edit", async () => {
        const board = await mountBoardTasks({ tasks: [full] });
        provider.updateTaskDetails.mockRejectedValue(
            new Error(EPIC_RULE_ERROR.epic_has_members)
        );
        act(() => board.api.updateTaskDetails("a", { type: "bug" }));
        await settle();

        expect(toastError).toHaveBeenCalledExactlyOnceWith(
            "epics.errors.epicHasMembers"
        );
    });

    it.each([
        ["saved", () => Promise.resolve()],
        ["refused", () => Promise.reject(new Error("refused"))],
    ])("refreshes the Board and Activity once %s", async (_name, answer) => {
        const board = await mountBoardTasks({ tasks: [full] });
        board.client.setQueryData(activityKey("a"), []);
        provider.updateTaskDetails.mockImplementation(answer);
        act(() => board.api.updateTaskDetails("a", { title: "New" }));
        await settle();

        expect(
            board.client.getQueryState(activityKey("a"))?.isInvalidated
        ).toBe(true);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["refreshes", "assignee", { assignee: person }, true],
        ["refreshes", "author", { author: person }, true],
        ["leaves", "title", { title: "New" }, false],
    ])(
        "%s the Task's Watchers after a changed %s",
        async (_verb, _field, details, refreshed) => {
            const watchersKey = notificationsKeys.taskWatchers({
                projectId: PROJECT_ID,
                taskId: "a",
            });
            const board = await mountBoardTasks({ tasks: [task("a")] });
            board.client.setQueryData(watchersKey, []);
            act(() => board.api.updateTaskDetails("a", details));
            await settle();

            expect(board.client.getQueryState(watchersKey)?.isInvalidated).toBe(
                refreshed
            );
        }
    );
});

describe("updateTaskStatus", () => {
    it("moves the Task at once, saves it and refreshes", async () => {
        const board = await mountBoardTasks({ tasks: [task("a")] });
        board.client.setQueryData(activityKey("a"), []);
        act(() => board.api.updateTaskStatus("a", "doing"));

        expect(board.cached("a")?.status).toBe("doing");
        await settle();
        expect(provider.updateTaskRecord).toHaveBeenCalledExactlyOnceWith("a", {
            status: "doing",
        });
        expect(
            board.client.getQueryState(activityKey("a"))?.isInvalidated
        ).toBe(true);
        await settle(REFRESH_MS);
        expect(provider.fetchBoardTasks).toHaveBeenCalledTimes(2);
    });

    it("lets a Task whose Subtasks are Done into Done", async () => {
        const board = await mountBoardTasks({
            tasks: [
                task("a"),
                task("child", { parentId: "a", status: "done" }),
            ],
        });
        act(() => board.api.updateTaskStatus("a", "done"));
        await settle();

        expect(provider.updateTaskRecord).toHaveBeenCalledTimes(1);
    });

    it.each([
        [
            "an open Subtask",
            [task("a"), task("child", { parentId: "a" })],
            "subtasks.doneRefused",
        ],
        [
            "an open blocker",
            [task("a", { blockerIds: ["b"] }), task("b")],
            "taskLinks.blockedDoneRefused",
        ],
    ])(
        "keeps a Task with %s out of Done, with a toast and no request",
        async (_name, tasks, message) => {
            const board = await mountBoardTasks({ tasks });
            act(() => board.api.updateTaskStatus("a", "done"));
            await settle();

            expect(board.cached("a")?.status).toBe("todo");
            expect(provider.updateTaskRecord).not.toHaveBeenCalled();
            expect(toastError.mock.calls.map(([text]) => text)).toEqual([
                message,
            ]);
        }
    );

    it.each([
        ["any reason", "refused", "Failed to update task status"],
        [
            "open Subtasks",
            PARENT_GATE_ERROR.incomplete_subtasks,
            "subtasks.doneRefused",
        ],
        [
            "an open blocker",
            TASK_DONE_ERROR.open_blocker,
            "taskLinks.blockedDoneRefused",
        ],
        [
            "another Parent Task rule",
            PARENT_GATE_ERROR.active_subtasks,
            "subtasks.archiveRefused",
        ],
    ])(
        "goes back when the server refuses for %s, with its toast",
        async (_name, error, message) => {
            provider.updateTaskRecord.mockRejectedValue(new Error(error));
            const board = await mountBoardTasks({ tasks: [task("a")] });
            act(() => board.api.updateTaskStatus("a", "doing"));
            await settle();

            expect(board.cached("a")?.status).toBe("todo");
            expect(toastError.mock.calls.map(([text]) => text)).toEqual([
                message,
            ]);
        }
    );
});
