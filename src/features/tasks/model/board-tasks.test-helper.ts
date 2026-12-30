/**
 * Harness of the Board Tasks hook tests (`*.hook.test.ts`): the hooks run in
 * React with a real `QueryClient`; the Tasks and Boards providers, Supabase
 * Realtime and toasts are fakes, put in place of the real objects' methods,
 * so a test file may import anything in any order. Time is fake too:
 * `settle()` lets requests answer, `settle(REFRESH_MS)` also the coalesced
 * Realtime refresh.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { PropsWithChildren } from "react";

import {
    notifyManager,
    QueryClient,
    QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import i18n from "i18next";
import { createElement } from "react";
import { initReactI18next } from "react-i18next";
import { toast } from "sonner";
import { vi } from "vitest";

import type { BoardColumn } from "@/entities/board";
import type { BoardTasksCache, Task } from "@/entities/task";
import type { TasksProvider } from "@/features/tasks/api/tasks-provider";
import type { TaskSprintsPort } from "@/features/tasks/model/task-sprints-port";

import { boardKeys } from "@/entities/board";
import { taskKeys } from "@/entities/task";
import { resolveBoardsProvider } from "@/features/boards";
import { leaveGuestSession, startGuestSession } from "@/features/guest-mode";
import { labelKeys } from "@/features/labels";
import { resolveTasksProvider } from "@/features/tasks/api/resolve-tasks-provider";
import { TaskSprintsPortProvider } from "@/features/tasks/model/task-sprints-port";
import { useArchiveTasks } from "@/features/tasks/model/use-archive-tasks";
import { useBoardTasks } from "@/features/tasks/model/use-board-tasks";
import { useCreateTask } from "@/features/tasks/model/use-create-task";
import { useDeleteTasks } from "@/features/tasks/model/use-delete-tasks";
import { useMoveTaskToBoard } from "@/features/tasks/model/use-move-task-to-board";
import { useMoveTasks } from "@/features/tasks/model/use-move-tasks";
import { useSubtaskMutations } from "@/features/tasks/model/use-subtask-mutations";
import { useTaskLinkMutations } from "@/features/tasks/model/use-task-link-mutations";
import { useUpdateTask } from "@/features/tasks/model/use-update-task";
import { supabase } from "@/shared/api/supabase";

type FakeChannel = {
    handlers: Array<{
        config: { filter: string; table: string };
        onEvent: (event: RealtimeEvent) => void;
    }>;
    onStatus?: (status: string) => void;
    open: boolean;
    topic: string;
};

type RealtimeEvent = {
    eventType: "DELETE" | "INSERT" | "UPDATE";
    new: Record<string, unknown>;
    old: Record<string, unknown>;
};

/** Every channel the running test's hooks opened. */
const channels: FakeChannel[] = [];

export const PROJECT_ID = "project-1";
export const BOARD_ID = "board-1";
export const OTHER_BOARD_ID = "board-2";

/** Past the Realtime controller's debounce and its upper bound. */
export const REFRESH_MS = 1100;

const COLUMNS: BoardColumn[] = [
    { id: "todo", isDone: false, name: "To Do" },
    { id: "doing", isDone: false, name: "Doing" },
    { id: "done", isDone: true, name: "Done" },
];

export const toastError = vi.fn();
export const fetchBoardColumns =
    vi.fn<(boardId: string) => Promise<BoardColumn[]>>();

/** The fake Tasks provider of the running test: every request goes through. */
export const provider = {} as {
    [Method in keyof TasksProvider]: ReturnType<
        typeof vi.fn<TasksProvider[Method]>
    >;
};

type HarnessOptions = {
    boardId?: string;
    guest?: boolean;
    projectId?: string;
    sprintsPort?: TaskSprintsPort;
    tasks?: Task[];
};

/** What the Board holds on the server: what the next fetch answers. */
export function boardCacheOf(tasks: readonly Task[]): BoardTasksCache {
    const nextPosition = new Map<string, number>();
    return {
        taskPositions: new Map(
            tasks.map((task) => {
                const position = nextPosition.get(task.status) ?? 0;
                nextPosition.set(task.status, position + 1);
                return [task.id, position] as const;
            })
        ),
        tasks: [...tasks],
    };
}

/** A promise the test settles itself: a request still on its way. */
export function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, reject, resolve };
}

/** Mount the Board Tasks hooks as a page does and wait for the Board. */
export async function mountBoardTasks(options: HarnessOptions = {}) {
    const boardId = options.boardId ?? BOARD_ID;
    const projectId = options.projectId ?? PROJECT_ID;
    if (options.guest) await startGuestSession();
    if (options.tasks) serveBoard(options.tasks);

    const client = new QueryClient({
        defaultOptions: {
            queries: { gcTime: Infinity, retry: false, staleTime: Infinity },
        },
    });
    client.setQueryData(boardKeys.columns(projectId, boardId), COLUMNS);
    client.setQueryData(labelKeys.project(projectId), []);

    const wrapper = ({ children }: PropsWithChildren) => {
        const page = options.sprintsPort
            ? createElement(TaskSprintsPortProvider, {
                  children,
                  port: options.sprintsPort,
              })
            : children;
        return createElement(QueryClientProvider, { client }, page);
    };
    const view = renderHook(
        (ids: { boardId: string; projectId: string }) =>
            useBoardTasksApi(ids.projectId, ids.boardId),
        { initialProps: { boardId, projectId }, wrapper }
    );
    await settle();

    return {
        /** The hooks' latest return value. */
        get api() {
            return view.result.current;
        },
        /** The Task as the Board's cache shows it. */
        cached: (taskId: string) =>
            client
                .getQueryData<BoardTasksCache>(
                    taskKeys.board(projectId, boardId)
                )
                ?.tasks.find((task) => task.id === taskId),
        client,
        showBoard: (nextBoardId: string, nextProjectId = projectId) =>
            view.rerender({ boardId: nextBoardId, projectId: nextProjectId }),
        /** Ids of the Board's Tasks, in the order shown. */
        shownIds: () => view.result.current.tasks.map((task) => task.id),
        unmount: view.unmount,
        wrapper,
    };
}

/** Realtime channels now open, as the hooks subscribed to them. */
export function openChannels(): FakeChannel[] {
    return channels.filter((channel) => channel.open);
}

/** The `tasks` row Realtime sends for a Task. */
export function realtimeRow(
    item: Task,
    overrides: Record<string, unknown> = {}
): Record<string, unknown> {
    return {
        archived_at: item.archivedAt ?? null,
        archived_by: null,
        assignee_id: item.assignee?.id ?? null,
        author_id: item.author?.id ?? null,
        board_id: item.boardId,
        created_at: item.createdAt,
        deadline: item.deadline ?? null,
        epic_color: item.epicColor ?? null,
        epic_id: item.epicId ?? null,
        estimate: item.estimate ?? null,
        id: item.id,
        linked_commit_sha: item.linkedCommitSha ?? null,
        parent_id: item.parentId ?? null,
        position: 0,
        priority: item.priority ?? null,
        project_id: PROJECT_ID,
        sprint_id: item.sprintId ?? null,
        sprint_position: item.sprintPosition ?? null,
        status: item.status,
        task_key: item.key,
        task_type: item.type,
        title: item.title,
        ...overrides,
    };
}

/** Deliver one `postgres_changes` event on every open channel. */
export function receive(
    table: "task_git_links" | "tasks",
    event: Partial<RealtimeEvent> & Pick<RealtimeEvent, "eventType">
) {
    act(() => {
        for (const channel of openChannels()) {
            for (const handler of channel.handlers) {
                if (handler.config.table !== table) continue;
                handler.onEvent({ new: {}, old: {}, ...event });
            }
        }
    });
}

/** Let requests answer and React render; `ms` also moves the clock. */
export async function settle(ms = 0) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
}

/** Before each test: fresh fakes, fake time. */
export async function setUpBoardTasksTest() {
    vi.useFakeTimers();
    // React Query notifies on a timer by default, which would stand still.
    notifyManager.setScheduler(queueMicrotask);
    // `cimode`: `t` answers with the key, which the tests assert.
    await i18n.use(initReactI18next).init({ lng: "cimode", resources: {} });

    toastError.mockReset();
    vi.spyOn(toast, "error").mockImplementation(toastError);
    fakeRealtime();
    Object.assign(provider, freshProvider());
    fetchBoardColumns.mockReset().mockResolvedValue(COLUMNS);
    for (const guest of [false, true]) {
        const tasksProvider = resolveTasksProvider(guest);
        for (const name of Object.keys(provider) as (keyof TasksProvider)[]) {
            vi.spyOn(tasksProvider, name).mockImplementation(provider[name]);
        }
        vi.spyOn(
            resolveBoardsProvider(guest),
            "fetchBoardColumns"
        ).mockImplementation(fetchBoardColumns);
    }
}

export function task(id: string, overrides: Partial<Task> = {}): Task {
    return {
        boardId: BOARD_ID,
        createdAt: "2026-12-01T00:00:00.000Z",
        id,
        key: `TASK-${id}`,
        status: "todo",
        title: `Task ${id}`,
        type: "task",
        ...overrides,
    };
}

/** After each test: unmount, then nothing of it is left for the next one. */
export async function tearDownBoardTasksTest() {
    cleanup();
    await settle(REFRESH_MS);
    leaveGuestSession();
    vi.restoreAllMocks();
    vi.useRealTimers();
}

function fakeRealtime() {
    channels.length = 0;
    vi.spyOn(supabase, "channel").mockImplementation((topic) => {
        const channel = {
            handlers: [] as FakeChannel["handlers"],
            on: (
                _type: string,
                config: FakeChannel["handlers"][number]["config"],
                onEvent: FakeChannel["handlers"][number]["onEvent"]
            ) => {
                channel.handlers.push({ config, onEvent });
                return channel;
            },
            onStatus: undefined as FakeChannel["onStatus"],
            open: false,
            subscribe: (onStatus: FakeChannel["onStatus"]) => {
                channel.onStatus = onStatus;
                channel.open = true;
                return channel;
            },
            topic,
        };
        channels.push(channel);
        return channel as unknown as RealtimeChannel;
    });
    vi.spyOn(supabase, "removeChannel").mockImplementation((channel) => {
        (channel as unknown as FakeChannel).open = false;
        return Promise.resolve("ok");
    });
}

/** A provider whose every request goes through; tests change the answers. */
function freshProvider(): typeof provider {
    return {
        archiveTaskRecord: vi.fn(() => Promise.resolve()),
        archiveTaskRecords: vi.fn((taskIds) =>
            Promise.resolve({ archivedCount: taskIds.length })
        ),
        clearTaskParent: vi.fn((taskId) => Promise.resolve(task(taskId))),
        createSubtaskRecord: vi.fn(() => Promise.resolve(task("created"))),
        createTaskLinkRecord: vi.fn((taskId) => Promise.resolve(task(taskId))),
        createTaskRecord: vi.fn(() => Promise.resolve(task("created"))),
        deleteTaskLinkRecord: vi.fn(() => Promise.resolve()),
        deleteTaskRecord: vi.fn(() => Promise.resolve()),
        fetchArchivedTasks: vi.fn(() => Promise.resolve([])),
        fetchBoardTasks: vi.fn(() => Promise.resolve(boardCacheOf([]))),
        fetchProjectEpics: vi.fn(() => Promise.resolve([])),
        fetchProjectTasks: vi.fn(() => Promise.resolve([])),
        fetchTaskByKey: vi.fn(() => Promise.resolve(null)),
        fetchTaskDetails: vi.fn(() => Promise.resolve(null)),
        fetchTaskLabelIds: vi.fn(() => Promise.resolve([])),
        fetchTeamTasks: vi.fn(() => Promise.resolve([])),
        moveTaskTreeToBoard: vi.fn(() => Promise.resolve()),
        persistTaskMoves: vi.fn(() => Promise.resolve()),
        restoreTaskRecord: vi.fn(() => Promise.resolve()),
        setTaskParent: vi.fn((childId) => Promise.resolve(task(childId))),
        updateTaskDetails: vi.fn(() => Promise.resolve()),
        updateTaskRecord: vi.fn(() => Promise.resolve()),
    };
}

/** What the Board's next fetches answer. */
function serveBoard(tasks: readonly Task[]) {
    provider.fetchBoardTasks.mockResolvedValue(boardCacheOf(tasks));
}

/** Every Board Tasks hook together, under one name per action. */
function useBoardTasksApi(projectId: string, boardId: string) {
    return {
        ...useBoardTasks(projectId, boardId),
        ...useArchiveTasks(projectId, boardId),
        ...useCreateTask(projectId, boardId),
        ...useDeleteTasks(projectId, boardId),
        ...useMoveTaskToBoard(projectId, boardId),
        ...useMoveTasks(projectId, boardId),
        ...useSubtaskMutations(projectId, boardId),
        ...useTaskLinkMutations(projectId),
        ...useUpdateTask(projectId, boardId),
    };
}
