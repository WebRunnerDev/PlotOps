import { vi } from "vitest";

import {
    getGuestSandbox,
    GUEST_SEED_ACTOR_ID,
    startGuestSession,
    updateGuestSandbox,
} from "@/features/guest-mode";
import { guestTasksProvider } from "@/features/tasks/api/guest-tasks";

import { describeTasksProviderContract } from "./tasks-provider.contract.test-helper";

const TIMESTAMP = "2026-12-01T00:00:00.000Z";

describeTasksProviderContract("Guest Mode sandbox", async () => {
    stubSessionStorage();
    await startGuestSession();

    const main = addProject("contract", 2);
    const other = addProject("contract-other", 1);
    const openSprintId = crypto.randomUUID();
    const labelId = crypto.randomUUID();
    const repositoryId = crypto.randomUUID();
    updateGuestSandbox((sandbox) => {
        sandbox.sprints.push({
            boardId: main.boardIds[0]!,
            committedTaskIds: [],
            completedTaskIds: [],
            createdAt: TIMESTAMP,
            id: openSprintId,
            name: "Contract Sprint",
            projectId: main.projectId,
            state: "draft",
        });
        sandbox.labels.push({
            color: "blue",
            id: labelId,
            name: "Contract",
            projectId: main.projectId,
        });
        sandbox.projects
            .find((project) => project.id === main.projectId)!
            .repositories.push({
                defaultBranch: "main",
                fullName: "acme/contract",
                githubRepoId: 1,
                htmlUrl: "https://github.com/acme/contract",
                id: repositoryId,
            });
    });

    return {
        actorId: GUEST_SEED_ACTOR_ID,
        boardId: main.boardIds[0]!,
        cleanup: async () => {
            vi.unstubAllGlobals();
        },
        fetchWatcherIds: async (taskId) =>
            (getGuestSandbox()?.taskWatchers ?? [])
                .filter((row) => row.taskId === taskId)
                .map((row) => row.userId),
        labelId,
        openSprintId,
        otherProject: {
            boardId: other.boardIds[0]!,
            projectId: other.projectId,
        },
        projectId: main.projectId,
        provider: guestTasksProvider,
        repositoryId,
        secondBoardId: main.boardIds[1]!,
        unwatch: async (taskId) => {
            updateGuestSandbox((sandbox) => {
                sandbox.taskWatchers = sandbox.taskWatchers?.filter(
                    (row) => row.taskId !== taskId
                );
            });
        },
    };
});

/** An empty Project whose Boards have the columns a new Board gets. */
function addProject(slug: string, boardCount: number) {
    const projectId = crypto.randomUUID();
    const boardIds = Array.from({ length: boardCount }, () =>
        crypto.randomUUID()
    );
    updateGuestSandbox((sandbox) => {
        sandbox.projects.push({
            createdAt: TIMESTAMP,
            description: null,
            id: projectId,
            isPrivate: false,
            name: slug,
            repositories: [],
            slug,
            teamId: sandbox.teams[0]!.id,
            updatedAt: TIMESTAMP,
        });
        for (const [position, id] of boardIds.entries()) {
            sandbox.boards.push({
                allowedHeadPatterns: [],
                columns: [
                    { id: "todo", isDone: false, name: "To Do", position: 0 },
                    {
                        id: "in_progress",
                        isDone: false,
                        name: "In Progress",
                        position: 1,
                    },
                    {
                        id: "in_review",
                        isDone: false,
                        name: "In Review",
                        position: 2,
                    },
                    { id: "done", isDone: true, name: "Done", position: 3 },
                ],
                defaultTaskType: "task",
                id,
                name: `${slug} ${position}`,
                position,
                projectId,
                repositoryBaseBranches: [],
            });
        }
    });
    return { boardIds, projectId };
}

function stubSessionStorage(): void {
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
