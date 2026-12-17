// A List cell edit through the Guest sandbox: the row in the List's cache
// changes at once, the Task gets the panel's write, and a refused write puts
// the row back. The List itself is not fetched again.
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestSandbox, GuestTask } from "@/features/guest-mode";
import type { ListPage, ListTask } from "@/features/list";
import type { ListCellEdit } from "@/widgets/list-page/lib/list-cell-edit";

const PROJECT = "p-cell";
const BOARD = "b-main";
const OWNER = { id: "u-owner", name: "Olga Owner" };
const TODAY = "2026-12-17";

/**
 * Load the List into a fresh cache, as the page does, then run `edit` on
 * the row with this id. `meanwhile` changes the sandbox after the List read
 * its rows, as another person's edit would.
 */
async function editCell(
    id: string,
    edit: ListCellEdit,
    meanwhile?: (sandbox: GuestSandbox) => void
) {
    const guestMode = await import("@/features/guest-mode");
    guestMode.startGuestSession();
    guestMode.updateGuestSandbox(writeFixture);
    const { resolveListProvider } =
        await import("@/features/list/api/resolve-list-provider");
    const { DEFAULT_LIST_QUERY, listResultsKey } =
        await import("@/features/list");
    const { taskKeys } = await import("@/entities/task");
    const { editListCell } =
        await import("@/widgets/list-page/model/use-list-cell-edit");

    const query = { ...DEFAULT_LIST_QUERY, conditions: [] };
    const page = await resolveListProvider(true).fetchListPage({
        limit: 50,
        offset: 0,
        projectId: PROJECT,
        query,
        today: TODAY,
    });
    const queryClient = new QueryClient();
    const listKey = taskKeys.list(PROJECT, listResultsKey(query), TODAY);
    queryClient.setQueryData<InfiniteData<ListPage>>(listKey, {
        pageParams: [{ offset: 0 }],
        pages: [page],
    });
    if (meanwhile) guestMode.updateGuestSandbox(meanwhile);

    const row = page.tasks.find((item) => item.id === id);
    if (!row) throw new Error(`No List row ${id}`);
    const outcome = await editListCell({
        edit,
        guest: true,
        projectId: PROJECT,
        queryClient,
        task: row,
    }).then(
        () => "saved" as const,
        () => "failed" as const
    );
    const shown = (taskId: string): ListTask | undefined =>
        queryClient
            .getQueryData<InfiniteData<ListPage>>(listKey)
            ?.pages.flatMap((item) => item.tasks)
            .find((item) => item.id === taskId);
    return {
        listRefetched: queryClient.getQueryState(listKey)?.isInvalidated,
        outcome,
        shown,
        task: (taskId: string) =>
            guestMode
                .getGuestSandbox()
                ?.tasks.find((item: GuestTask) => item.id === taskId),
    };
}

function stubSessionStorage() {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => store.get(key) ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    });
}

function task(
    fields: Partial<GuestTask> & Pick<GuestTask, "id" | "key" | "title">
): GuestTask {
    return {
        author: OWNER,
        boardId: BOARD,
        createdAt: "2026-12-01T10:00:00.000Z",
        position: 0,
        priority: "medium",
        projectId: PROJECT,
        status: "todo",
        type: "task",
        ...fields,
    };
}

function writeFixture(sandbox: GuestSandbox) {
    sandbox.boards.push({
        allowedHeadPatterns: [],
        columns: [
            { id: "todo", isDone: false, name: "To Do", position: 0 },
            { id: "done", isDone: true, name: "Done", position: 1 },
        ],
        defaultTaskType: "task",
        id: BOARD,
        name: "Main",
        position: 0,
        projectId: PROJECT,
        repositoryBaseBranches: [],
    });
    sandbox.labels.push(
        { color: "blue", id: "l-api", name: "api", projectId: PROJECT },
        { color: "gray", id: "l-docs", name: "docs", projectId: PROJECT }
    );
    sandbox.tasks.push(
        task({ id: "plain", key: "TASK-1", title: "Plain" }),
        task({ id: "parent", key: "TASK-2", title: "Parent" }),
        task({
            id: "open-subtask",
            key: "TASK-3",
            parentId: "parent",
            title: "Open Subtask",
        }),
        task({
            id: "labelled",
            key: "TASK-4",
            labelIds: ["l-api"],
            title: "Labelled",
        })
    );
}

beforeEach(() => {
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("List cell edit in Guest Mode", () => {
    it("shows the new Priority on the row and saves it on the Task, without fetching the List again", async () => {
        const result = await editCell("plain", {
            kind: "priority",
            priority: "urgent",
        });
        expect(result.outcome).toBe("saved");
        expect(result.shown("plain")?.priority).toBe("urgent");
        expect(result.task("plain")?.priority).toBe("urgent");
        expect(result.listRefetched).toBe(false);
    });

    it("moves the row to the Done column", async () => {
        const result = await editCell("plain", {
            column: { id: "done", isDone: true, name: "Done" },
            kind: "status",
        });
        expect(result.outcome).toBe("saved");
        expect(result.shown("plain")).toMatchObject({
            columnName: "Done",
            isDone: true,
        });
        expect(result.task("plain")?.status).toBe("done");
    });

    it("puts the row back when the Done gate refuses a Parent Task with an open Subtask", async () => {
        const result = await editCell("parent", {
            column: { id: "done", isDone: true, name: "Done" },
            kind: "status",
        });
        expect(result.outcome).toBe("failed");
        expect(result.shown("parent")).toMatchObject({
            columnName: "To Do",
            isDone: false,
            status: "todo",
        });
        expect(result.task("parent")?.status).toBe("todo");
    });

    it("keeps a Label someone added after the List read the row", async () => {
        const result = await editCell(
            "labelled",
            { add: ["l-docs"], kind: "labels", remove: ["l-api"] },
            (sandbox) => {
                const row = sandbox.tasks.find(
                    (item) => item.id === "labelled"
                );
                if (row) row.labelIds = ["l-api", "l-late"];
            }
        );
        expect(result.outcome).toBe("saved");
        expect(result.task("labelled")?.labelIds).toEqual(["l-late", "l-docs"]);
    });
});
