import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Guest side of the Comments, Activity, Notifications and Team people
// seams: every call answers from the sandbox. Supabase throws on any use.
vi.mock("@/shared/api/supabase", () => ({
    supabase: new Proxy(
        {},
        {
            get() {
                throw new Error("Guest Mode reached Supabase");
            },
        }
    ),
}));

async function startComments() {
    const { sandbox } = await startGuest();
    const { resolveTaskCommentsProvider } =
        await import("@/features/tasks/api/resolve-task-comments-provider");
    const { id: taskId, projectId } = sandbox.tasks[0]!;
    return {
        projectId,
        provider: resolveTaskCommentsProvider(true),
        taskId,
    };
}

async function startGuest() {
    const guestMode = await import("@/features/guest-mode");
    await guestMode.startGuestSession();
    return { guestMode, sandbox: guestMode.getGuestSandbox()! };
}

async function startNotifications() {
    const { sandbox } = await startGuest();
    const { resolveNotificationsProvider } =
        await import("@/features/notifications/api/resolve-notifications-provider");
    return {
        provider: resolveNotificationsProvider(true),
        task: sandbox.tasks[0]!,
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

beforeEach(() => {
    vi.resetModules();
    stubSessionStorage();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("Guest Comments provider", () => {
    it("lists a created Comment", async () => {
        const { projectId, provider, taskId } = await startComments();

        const created = await provider.createComment({
            body: "<p>new</p>",
            projectId,
            taskId,
        });

        const page = await provider.fetchCommentsPage(taskId, undefined);
        expect(page.comments.map((comment) => comment.id)).toContain(
            created.id
        );
    });

    it("lists an updated Comment with its new body", async () => {
        const { projectId, provider, taskId } = await startComments();
        const { id } = await provider.createComment({
            body: "<p>old</p>",
            projectId,
            taskId,
        });

        await provider.updateComment(id, "<p>edited</p>");

        const page = await provider.fetchCommentsPage(taskId, undefined);
        expect(page.comments.find((comment) => comment.id === id)?.body).toBe(
            "<p>edited</p>"
        );
    });

    it("no longer lists a deleted Comment", async () => {
        const { projectId, provider, taskId } = await startComments();
        const { id } = await provider.createComment({
            body: "<p>gone</p>",
            projectId,
            taskId,
        });

        await provider.deleteComment(id);

        const page = await provider.fetchCommentsPage(taskId, undefined);
        expect(page.comments.map((comment) => comment.id)).not.toContain(id);
    });
});

describe("Guest Activity provider", () => {
    it("reads the seeded Activity of a Task", async () => {
        const { sandbox } = await startGuest();
        const { resolveTaskActivityProvider } =
            await import("@/features/tasks/api/resolve-task-activity-provider");

        const events = await resolveTaskActivityProvider(
            true
        ).fetchTaskActivity(sandbox.activity[0]!.taskId);

        expect(events.length).toBeGreaterThan(0);
    });
});

describe("Guest Notifications provider", () => {
    const FIRST_PAGE = { cleanupFirst: true, limit: 100, offset: 0 };

    it("marks one Notification read, then unread again", async () => {
        const { provider } = await startNotifications();
        const before = await provider.countUnread({});
        const list = await provider.fetchNotifications(FIRST_PAGE);
        const unread = list.find((item) => !item.readAt)!;

        await provider.markRead([unread.id]);
        expect(await provider.countUnread({})).toBe(before - 1);

        await provider.markUnread([unread.id]);
        expect(await provider.countUnread({})).toBe(before);
    });

    it("marks every Notification read", async () => {
        const { provider } = await startNotifications();
        expect(await provider.countUnread({})).toBeGreaterThan(0);

        await provider.markAllRead({});

        expect(await provider.countUnread({})).toBe(0);
    });

    it("finds the Board and Project of a Task", async () => {
        const { provider, task } = await startNotifications();

        expect(await provider.fetchTaskNavigation({ taskId: task.id })).toEqual(
            { boardId: task.boardId, projectId: task.projectId }
        );
    });

    it("rejects the navigation to a Task the sandbox lacks", async () => {
        const { provider } = await startNotifications();

        await expect(
            provider.fetchTaskNavigation({ taskId: "missing" })
        ).rejects.toThrow("Guest task not found");
    });

    it("adds and removes the visitor's own Watch", async () => {
        const { provider, task } = await startNotifications();
        const target = { projectId: task.projectId, taskId: task.id };

        await provider.addTaskWatch(target);
        expect(await provider.fetchTaskWatchers(target)).toMatchObject({
            isWatching: true,
        });

        await provider.removeTaskWatch(target);
        expect(await provider.fetchTaskWatchers(target)).toMatchObject({
            isWatching: false,
        });
    });

    it("rejects a Watch for somebody else", async () => {
        const { provider, task } = await startNotifications();

        await expect(
            provider.addTaskWatch({
                projectId: task.projectId,
                taskId: task.id,
                userId: "other-member",
            })
        ).rejects.toThrow(/self-only/);
    });
});

describe("Guest Teams provider, people", () => {
    it("the demo Team has no Members besides its Owner", async () => {
        const { sandbox } = await startGuest();
        const { resolveTeamsProvider } =
            await import("@/features/teams/api/resolve-teams-provider");

        expect(
            await resolveTeamsProvider(true).fetchTeamMembers(
                sandbox.teams[0]!.id
            )
        ).toEqual({ data: [], error: null });
    });

    it("the Owner's profile is the demo identity", async () => {
        const { guestMode, sandbox } = await startGuest();
        const { resolveTeamsProvider } =
            await import("@/features/teams/api/resolve-teams-provider");
        const { ownerId } = sandbox.teams[0]!;

        const { data } =
            await resolveTeamsProvider(true).fetchTeamOwnerProfile(ownerId);

        expect(data).toMatchObject({
            id: ownerId,
            username: guestMode.getGuestDisplayIdentity()!.username,
        });
    });
});
