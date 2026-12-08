import type {
    GuestGitHubRepo,
    GuestPerson,
    GuestSandbox,
} from "../model/types";

/** Fixed demo actor — chrome identity only; not a Supabase user. */
export const GUEST_SEED_ACTOR_ID =
    "a0000000-0000-4000-8000-000000000001" as const;

const ACTOR: GuestPerson = {
    id: GUEST_SEED_ACTOR_ID,
    name: "Demo Guest",
};

const TEAM_ID = "b0000000-0000-4000-8000-000000000001";
/** Seeded multi-repo Project «Web + API» — Try demo lands on this Board. */
export const GUEST_DEMO_PROJECT_ID =
    "b0000000-0000-4000-8000-000000000010" as const;
/** Seeded Board for the «Web + API» demo Project. */
export const GUEST_DEMO_BOARD_ID =
    "b0000000-0000-4000-8000-000000000012" as const;
const PROJ_GIT_ID = GUEST_DEMO_PROJECT_ID;
const PROJ_PLAIN_ID = "b0000000-0000-4000-8000-000000000011";
/** «Web + API» Repositories (ADR 0035): the frontend and the backend. */
export const GUEST_DEMO_WEB_REPOSITORY_ID =
    "b0000000-0000-4000-8000-000000000050" as const;
export const GUEST_DEMO_API_REPOSITORY_ID =
    "b0000000-0000-4000-8000-000000000051" as const;
const REPO_WEB = {
    defaultBranch: "main",
    fullName: "plotops-demo/web",
    githubRepoId: 999_000_001,
    htmlUrl: "https://github.com/plotops-demo/web",
    id: GUEST_DEMO_WEB_REPOSITORY_ID,
    isPrivate: false,
};
const REPO_API = {
    defaultBranch: "develop",
    fullName: "plotops-demo/api",
    githubRepoId: 999_000_002,
    htmlUrl: "https://github.com/plotops-demo/api",
    id: GUEST_DEMO_API_REPOSITORY_ID,
    isPrivate: false,
};
const BOARD_GIT_ID = GUEST_DEMO_BOARD_ID;
const BOARD_PLAIN_ID = "b0000000-0000-4000-8000-000000000013";
const SPRINT_ACTIVE_ID = "b0000000-0000-4000-8000-000000000020";
const SPRINT_DRAFT_ID = "b0000000-0000-4000-8000-000000000021";

const LABEL_FRONTEND = "b0000000-0000-4000-8000-000000000030";
const LABEL_BACKEND = "b0000000-0000-4000-8000-000000000031";
const LABEL_CI = "b0000000-0000-4000-8000-000000000032";
const LABEL_DOCS = "b0000000-0000-4000-8000-000000000033";
const LABEL_DESIGN = "b0000000-0000-4000-8000-000000000034";
const FIELD_REPRO = "b0000000-0000-4000-8000-000000000040";
const FIELD_DESC_GIT = "b0000000-0000-4000-8000-000000000041";
const FIELD_DESC_PLAIN = "b0000000-0000-4000-8000-000000000042";

const T01 = "b0000000-0000-4000-8000-000000000101";
const T02 = "b0000000-0000-4000-8000-000000000102";
const T03 = "b0000000-0000-4000-8000-000000000103";
const T04 = "b0000000-0000-4000-8000-000000000104";
const T05 = "b0000000-0000-4000-8000-000000000105";
const T06 = "b0000000-0000-4000-8000-000000000106";
const T07 = "b0000000-0000-4000-8000-000000000107";
const T08 = "b0000000-0000-4000-8000-000000000108";
const T09 = "b0000000-0000-4000-8000-000000000109";
const T10 = "b0000000-0000-4000-8000-000000000110";
const T11 = "b0000000-0000-4000-8000-000000000111";
const T12 = "b0000000-0000-4000-8000-000000000112";
const T13 = "b0000000-0000-4000-8000-000000000113";
const T14 = "b0000000-0000-4000-8000-000000000114";
const T15 = "b0000000-0000-4000-8000-000000000115";
const T16 = "b0000000-0000-4000-8000-000000000116";
const T17 = "b0000000-0000-4000-8000-000000000117";
const T18 = "b0000000-0000-4000-8000-000000000118";
const T19 = "b0000000-0000-4000-8000-000000000119";
const T20 = "b0000000-0000-4000-8000-000000000120";
const T21 = "b0000000-0000-4000-8000-000000000121";
const EPIC_GUEST = "b0000000-0000-4000-8000-000000000122";
const EPIC_GIT = "b0000000-0000-4000-8000-000000000123";
const LABEL_CONTENT = "b0000000-0000-4000-8000-000000000035";

const DEFAULT_COLUMNS = [
    { id: "todo", isDone: false, name: "To Do", position: 0 },
    { id: "in_progress", isDone: false, name: "In Progress", position: 1 },
    { id: "in_review", isDone: false, name: "In Review", position: 2 },
    { id: "done", isDone: true, name: "Done", position: 3 },
] as const;

/**
 * Canonical product Guest seed (TS). Not remote SQL / shared demo account.
 * Clone via {@link cloneGuestDemoSeed} — do not mutate this object in place.
 */
export const GUEST_DEMO_SEED: GuestSandbox = {
    activity: [
        {
            action: "updated",
            createdAt: "2026-08-03T10:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000201",
            metadata: {
                changes: [
                    {
                        field: "status",
                        from: { id: "todo", name: "To Do" },
                        to: { id: "in_progress", name: "In Progress" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T01,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-04T10:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000202",
            metadata: {
                changes: [
                    {
                        field: "priority",
                        from: "high",
                        to: "urgent",
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T02,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-04T14:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000203",
            metadata: {
                changes: [
                    {
                        field: "pr",
                        from: null,
                        to: { number: 41, state: "open" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T03,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-01T10:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000204",
            metadata: {
                changes: [
                    {
                        field: "status",
                        from: { id: "in_review", name: "In Review" },
                        to: { id: "done", name: "Done" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T04,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-07-30T10:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000205",
            metadata: {
                changes: [
                    {
                        field: "assignee",
                        from: null,
                        to: { name: "Demo Guest" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T11,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-04T22:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000206",
            metadata: {
                changes: [
                    {
                        field: "status",
                        from: { id: "in_progress", name: "In Progress" },
                        to: { id: "in_review", name: "In Review" },
                    },
                ],
            },
            projectId: PROJ_PLAIN_ID,
            taskId: T15,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T10:05:00.000Z",
            id: "c0000000-0000-4000-8000-000000000207",
            metadata: {
                changes: [
                    {
                        field: "subtask",
                        from: null,
                        to: { key: "TASK-20" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T06,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T10:05:00.000Z",
            id: "c0000000-0000-4000-8000-000000000208",
            metadata: {
                changes: [
                    {
                        field: "parent",
                        from: null,
                        to: { key: "TASK-6" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T20,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T11:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000209",
            metadata: {
                changes: [
                    {
                        field: "task_link",
                        from: null,
                        to: { key: "FEAT-2", kind: "relates_to" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T01,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T11:00:00.000Z",
            id: "c0000000-0000-4000-8000-000000000210",
            metadata: {
                changes: [
                    {
                        field: "task_link",
                        from: null,
                        to: { key: "FEAT-1", kind: "relates_to" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T02,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T11:10:00.000Z",
            id: "c0000000-0000-4000-8000-000000000212",
            metadata: {
                changes: [
                    {
                        field: "task_link",
                        from: null,
                        to: { key: "FEAT-2", kind: "blocks" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T03,
            user: ACTOR,
        },
        {
            action: "updated",
            createdAt: "2026-08-05T11:10:00.000Z",
            id: "c0000000-0000-4000-8000-000000000213",
            metadata: {
                changes: [
                    {
                        field: "task_link",
                        from: null,
                        to: { key: "TASK-3", kind: "blocks" },
                    },
                ],
            },
            projectId: PROJ_GIT_ID,
            taskId: T02,
            user: ACTOR,
        },
    ],
    boards: [
        {
            allowedHeadPatterns: ["feature/*", "fix/*", "bugfix/*"],
            autoAssignToCreator: false,
            columns: [...DEFAULT_COLUMNS],
            defaultTaskType: "task",
            id: BOARD_GIT_ID,
            isDevelopment: true,
            mergeTargetColumnId: null,
            mergeTargetMode: "last_column",
            name: "Board",
            position: 0,
            projectId: PROJ_GIT_ID,
            repositoryBaseBranches: [
                { baseBranch: "main", repositoryId: REPO_WEB.id },
                { baseBranch: "develop", repositoryId: REPO_API.id },
            ],
        },
        {
            allowedHeadPatterns: [],
            autoAssignToCreator: false,
            columns: [...DEFAULT_COLUMNS],
            defaultTaskType: "task",
            id: BOARD_PLAIN_ID,
            isDevelopment: true,
            mergeTargetColumnId: null,
            mergeTargetMode: "last_column",
            name: "Board",
            position: 0,
            projectId: PROJ_PLAIN_ID,
            repositoryBaseBranches: [],
        },
    ],
    comments: [
        {
            author: ACTOR,
            body: "<p>Landing the CTA on the existing sign-in secondary slot — no OAuth needed.</p>",
            createdAt: "2026-08-03T11:30:00.000Z",
            id: "e0000000-0000-4000-8000-000000000401",
            projectId: PROJ_GIT_ID,
            taskId: T01,
            updatedAt: "2026-08-03T11:30:00.000Z",
        },
        {
            author: ACTOR,
            body: "<p>Agreed — keep the demo CTA copy short.</p>",
            createdAt: "2026-08-03T11:45:00.000Z",
            id: "e0000000-0000-4000-8000-000000000404",
            parentId: "e0000000-0000-4000-8000-000000000401",
            projectId: PROJ_GIT_ID,
            taskId: T01,
            updatedAt: "2026-08-03T11:45:00.000Z",
        },
        {
            author: ACTOR,
            body: "<p>Fixtures look good on the CI tab — retry once to see the stream animation.</p>",
            createdAt: "2026-08-04T12:00:00.000Z",
            id: "e0000000-0000-4000-8000-000000000402",
            projectId: PROJ_GIT_ID,
            taskId: T02,
            updatedAt: "2026-08-04T12:00:00.000Z",
        },
        {
            author: ACTOR,
            body: "<p>Seed cards cover To Do → Done so the board looks populated on first open.</p>",
            createdAt: "2026-08-04T15:00:00.000Z",
            id: "e0000000-0000-4000-8000-000000000403",
            projectId: PROJ_GIT_ID,
            taskId: T03,
            updatedAt: "2026-08-04T15:00:00.000Z",
        },
    ],
    customFieldDefinitions: [
        {
            appliesTo: ["epic", "story", "task", "bug"],
            id: FIELD_DESC_GIT,
            name: "Description",
            position: 0,
            projectId: PROJ_GIT_ID,
            systemKey: "description",
        },
        {
            appliesTo: ["bug"],
            id: FIELD_REPRO,
            name: "Steps to reproduce",
            position: 1,
            projectId: PROJ_GIT_ID,
        },
        {
            appliesTo: ["epic", "story", "task", "bug"],
            id: FIELD_DESC_PLAIN,
            name: "Description",
            position: 0,
            projectId: PROJ_PLAIN_ID,
            systemKey: "description",
        },
    ],
    customFieldValues: [
        {
            fieldId: FIELD_REPRO,
            taskId: T11,
            value: "1. Open board on slow 3G\n2. Toggle offline then online\n3. Drag a card — subscription drops",
        },
    ],
    labels: [
        {
            color: "blue",
            id: LABEL_FRONTEND,
            name: "frontend",
            projectId: PROJ_GIT_ID,
        },
        {
            color: "purple",
            id: LABEL_BACKEND,
            name: "backend",
            projectId: PROJ_GIT_ID,
        },
        { color: "orange", id: LABEL_CI, name: "ci", projectId: PROJ_GIT_ID },
        {
            color: "gray",
            id: LABEL_DOCS,
            name: "docs",
            projectId: PROJ_GIT_ID,
        },
        {
            color: "pink",
            id: LABEL_DESIGN,
            name: "design",
            projectId: PROJ_PLAIN_ID,
        },
        {
            color: "green",
            id: LABEL_CONTENT,
            name: "content",
            projectId: PROJ_PLAIN_ID,
        },
    ],
    notifications: [
        {
            createdAt: "2026-08-04T10:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000301",
            kind: "assignment",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T02,
            taskKey: "FEAT-2",
            taskTitle: "Mock CI builds for guest session",
        },
        {
            createdAt: "2026-08-03T10:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000302",
            kind: "status_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                from: { id: "todo", name: "To Do" },
                to: { id: "in_progress", name: "In Progress" },
            },
            projectId: PROJ_GIT_ID,
            readAt: "2026-08-04T14:00:00.000Z",
            taskId: T01,
            taskKey: "FEAT-1",
            taskTitle: "Wire guest sign-in CTA",
        },
        {
            createdAt: "2026-08-02T10:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000303",
            kind: "priority_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                from: "low",
                to: "medium",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T11,
            taskKey: "BUG-11",
            taskTitle: "Flaky board Realtime reconnect",
        },
        {
            createdAt: "2026-08-05T10:06:00.000Z",
            id: "d0000000-0000-4000-8000-000000000304",
            kind: "subtask_change",
            metadata: {
                action: "created",
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                subtaskKey: "TASK-20",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T06,
            taskKey: "TASK-6",
            taskTitle: "Demo account chip in TopBar",
        },
        {
            createdAt: "2026-08-06T10:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000305",
            kind: "comment",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                commentId: "e0000000-0000-4000-8000-000000000401",
                source: "app",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T01,
            taskKey: "FEAT-1",
            taskTitle: "Wire guest sign-in CTA",
        },
        {
            createdAt: "2026-08-06T11:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000306",
            kind: "title_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                from: "Wire guest CTA",
                source: "app",
                to: "Wire guest sign-in CTA",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T01,
            taskKey: "FEAT-1",
            taskTitle: "Wire guest sign-in CTA",
        },
        {
            createdAt: "2026-08-06T12:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000307",
            kind: "description_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                source: "app",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T02,
            taskKey: "FEAT-2",
            taskTitle: "Mock CI builds for guest session",
        },
        {
            createdAt: "2026-08-06T13:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000308",
            kind: "labels_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                source: "app",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T03,
            taskKey: "TASK-3",
            taskTitle: "Seed demo kanban cards",
        },
        {
            createdAt: "2026-08-06T14:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000309",
            kind: "estimate_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                from: 3,
                source: "app",
                to: 5,
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T05,
            taskKey: "TASK-5",
            taskTitle: "Document local Guest Mode",
        },
        {
            createdAt: "2026-08-06T15:00:00.000Z",
            id: "d0000000-0000-4000-8000-000000000310",
            kind: "sprint_change",
            metadata: {
                actor: { id: GUEST_SEED_ACTOR_ID, name: "Demo Guest" },
                source: "app",
            },
            projectId: PROJ_GIT_ID,
            readAt: null,
            taskId: T04,
            taskKey: "FEAT-4",
            taskTitle: "Guest Session detection",
        },
    ],
    projects: [
        {
            createdAt: "2026-07-16T10:00:00.000Z",
            description:
                "Frontend and backend in two repositories on one Board — fake GitHub data for the Git/CI UI.",
            id: PROJ_GIT_ID,
            isPrivate: false,
            name: "Web + API",
            repositories: [{ ...REPO_WEB }, { ...REPO_API }],
            slug: "web-api",
            teamId: TEAM_ID,
            updatedAt: "2026-08-04T10:00:00.000Z",
        },
        {
            createdAt: "2026-07-18T10:00:00.000Z",
            description:
                "Name-only Project — board and backlog without a GitHub repo (connect later from Settings).",
            id: PROJ_PLAIN_ID,
            isPrivate: false,
            name: "Marketing Site",
            repositories: [],
            slug: "marketing-site",
            teamId: TEAM_ID,
            updatedAt: "2026-08-02T10:00:00.000Z",
        },
    ],
    sprints: [
        {
            boardId: BOARD_GIT_ID,
            committedTaskIds: [T01, T02, T03, T04, T05, T06],
            completedTaskIds: [],
            createdAt: "2026-07-26T10:00:00.000Z",
            endsOn: "2026-08-15",
            goal: "Ship a convincing Guest Mode walkthrough for portfolio reviewers.",
            id: SPRINT_ACTIVE_ID,
            name: "Sprint 14 — Demo Launch",
            projectId: PROJ_GIT_ID,
            startedAt: "2026-08-02T10:00:00.000Z",
            startsOn: "2026-08-02",
            state: "active",
        },
        {
            boardId: BOARD_GIT_ID,
            committedTaskIds: [],
            completedTaskIds: [],
            createdAt: "2026-08-03T10:00:00.000Z",
            goal: "Follow-ups after the demo launch.",
            id: SPRINT_DRAFT_ID,
            name: "Sprint 15 — Polish",
            projectId: PROJ_GIT_ID,
            state: "draft",
        },
    ],
    taskLinks: [
        {
            id: "c0000000-0000-4000-8000-000000000211",
            kind: "relates_to",
            sourceTaskId: T01,
            targetTaskId: T02,
        },
        {
            id: "c0000000-0000-4000-8000-000000000214",
            kind: "blocks",
            sourceTaskId: T03,
            targetTaskId: T02,
        },
    ],
    tasks: [
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-20T10:00:00.000Z",
            deadline: "2026-08-07",
            description:
                "<p>Primary secondary button on sign-in that starts a Guest Session.</p>",
            epicId: EPIC_GUEST,
            estimate: 5,
            gitLinks: [
                {
                    branchName: "feature/TASK-1-guest-signin-cta",
                    pr: {
                        number: 42,
                        state: "open",
                        url: "https://github.com/plotops-demo/web/pull/42",
                    },
                    repositoryId: REPO_WEB.id,
                },
                // A hotfix PR in the same Repository (ADR 0036).
                {
                    branchName: "hotfix/FEAT-1-cta-contrast",
                    pr: {
                        number: 44,
                        state: "merged",
                        url: "https://github.com/plotops-demo/web/pull/44",
                    },
                    repositoryId: REPO_WEB.id,
                },
            ],
            id: T01,
            key: "FEAT-1",
            labelIds: [LABEL_FRONTEND],
            position: 0,
            priority: "high",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 0,
            status: "in_progress",
            title: "Wire guest sign-in CTA",
            type: "story",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-21T11:00:00.000Z",
            deadline: "2026-08-06",
            description:
                "<p>Route guest sessions through the canned builds provider — no GitHub token.</p>",
            epicId: EPIC_GUEST,
            estimate: 8,
            gitLinks: [
                {
                    branchName: "feature/FEAT-2-guest-ci-mock",
                    pr: {
                        number: 43,
                        state: "open",
                        url: "https://github.com/plotops-demo/web/pull/43",
                    },
                    repositoryId: REPO_WEB.id,
                },
                {
                    branchName: "feature/FEAT-2-guest-ci-mock",
                    pr: {
                        number: 17,
                        state: "merged",
                        url: "https://github.com/plotops-demo/api/pull/17",
                    },
                    repositoryId: REPO_API.id,
                },
            ],
            id: T02,
            key: "FEAT-2",
            labelIds: [LABEL_CI, LABEL_BACKEND],
            position: 1,
            priority: "urgent",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 1,
            status: "in_progress",
            title: "Mock CI builds for guest session",
            type: "story",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-22T09:00:00.000Z",
            deadline: "2026-08-05",
            description:
                "<p>Populate the Guest Mode seed with a Team, two Projects, and about 15 colourful tasks.</p>",
            estimate: 3,
            gitLinks: [
                {
                    branchName: "feature/TASK-3-guest-seed-dataset",
                    pr: {
                        number: 15,
                        state: "open",
                        url: "https://github.com/plotops-demo/api/pull/15",
                    },
                    repositoryId: REPO_API.id,
                },
            ],
            id: T03,
            key: "TASK-3",
            labelIds: [LABEL_BACKEND],
            position: 0,
            priority: "high",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 2,
            status: "in_review",
            title: "Seed demo kanban cards",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-23T14:00:00.000Z",
            deadline: "2026-08-01",
            description:
                "<p>Guest detection is a Guest Session client flag — not a demo email/UUID.</p>",
            epicId: EPIC_GUEST,
            gitLinks: [
                {
                    branchName: "feature/TASK-4-is-guest-session",
                    pr: {
                        number: 38,
                        state: "merged",
                        url: "https://github.com/plotops-demo/web/pull/38",
                    },
                    repositoryId: REPO_WEB.id,
                },
            ],
            id: T04,
            key: "FEAT-4",
            labelIds: [LABEL_FRONTEND],
            position: 0,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 3,
            status: "done",
            title: "Guest Session detection",
            type: "story",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-24T08:00:00.000Z",
            deadline: "2026-07-31",
            description:
                "<p>Document Local Guest Mode and that Docker SQL seed is for RLS experiments only.</p>",
            gitLinks: [
                {
                    branchName: "docs/TASK-5-guest-creds-docs",
                    pr: {
                        number: 37,
                        state: "merged",
                        url: "https://github.com/plotops-demo/web/pull/37",
                    },
                    repositoryId: REPO_WEB.id,
                },
            ],
            id: T05,
            key: "TASK-5",
            labelIds: [LABEL_DOCS],
            position: 1,
            priority: "low",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 4,
            status: "done",
            title: "Document local Guest Mode",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-25T16:00:00.000Z",
            deadline: "2026-08-10",
            description:
                "<p>Show a Demo chip so reviewers know they are in Guest Mode.</p>",
            estimate: 2,
            id: T06,
            key: "TASK-6",
            position: 0,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_ACTIVE_ID,
            sprintPosition: 5,
            status: "todo",
            title: "Demo account chip in TopBar",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-26T10:00:00.000Z",
            description:
                "<p>Keep Search / Switch Project / Theme; Create Task stays local-only.</p>",
            id: T07,
            key: "TASK-7",
            position: 1,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_DRAFT_ID,
            sprintPosition: 0,
            status: "todo",
            title: "Narrow command palette for guests",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-27T12:00:00.000Z",
            description:
                "<p>Hide or no-op dangerous mutations that do not apply locally.</p>",
            id: T08,
            key: "TASK-8",
            position: 2,
            priority: "low",
            projectId: PROJ_GIT_ID,
            sprintId: SPRINT_DRAFT_ID,
            sprintPosition: 1,
            status: "todo",
            title: "Guard delete Team in guest mode",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-28T09:30:00.000Z",
            deadline: "2026-08-12",
            description:
                "<p>Git tab should return canned commits/PRs when Guest has no provider token.</p>",
            epicId: EPIC_GIT,
            gitLinks: [
                {
                    branchName: "feature/FEAT-9-git-fixtures",
                    repositoryId: REPO_WEB.id,
                },
            ],
            id: T09,
            key: "FEAT-9",
            labelIds: [LABEL_FRONTEND],
            position: 3,
            priority: "high",
            projectId: PROJ_GIT_ID,
            status: "todo",
            title: "Fixture commits and PR diffs",
            type: "story",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-29T15:00:00.000Z",
            description:
                "<p>Replay canned CI log lines so the CI tab looks alive without Actions.</p>",
            id: T10,
            key: "FEAT-10",
            labelIds: [LABEL_CI],
            position: 4,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            status: "todo",
            title: "Streaming fake build logs",
            type: "story",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-30T11:00:00.000Z",
            deadline: "2026-08-08",
            description:
                "<p>Reproduce drop under slow 3G and harden the subscription bounce.</p>",
            epicId: EPIC_GIT,
            gitLinks: [
                {
                    branchName: "fix/BUG-11-realtime-reconnect",
                    pr: {
                        number: 16,
                        state: "open",
                        url: "https://github.com/plotops-demo/api/pull/16",
                    },
                    repositoryId: REPO_API.id,
                },
            ],
            id: T11,
            key: "BUG-11",
            labelIds: [LABEL_BACKEND],
            position: 2,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            status: "in_progress",
            title: "Flaky board Realtime reconnect",
            type: "bug",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-31T13:00:00.000Z",
            deadline: "2026-07-28",
            description:
                "<p>Short paragraph pointing employers at Guest Mode from the README.</p>",
            id: T12,
            key: "TASK-12",
            labelIds: [LABEL_DOCS],
            position: 2,
            priority: "low",
            projectId: PROJ_GIT_ID,
            status: "done",
            title: "README portfolio tour",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-08-01T10:00:00.000Z",
            deadline: "2026-08-14",
            description:
                "<p>Sharper headline for the marketing site — no branch or PR until a repo is connected.</p>",
            estimate: 3,
            id: T13,
            key: "TASK-13",
            labelIds: [LABEL_DESIGN, LABEL_CONTENT],
            position: 0,
            priority: "medium",
            projectId: PROJ_PLAIN_ID,
            status: "todo",
            title: "Landing hero copy refresh",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-08-01T12:00:00.000Z",
            description:
                "<p>Backlog candidate — pricing FAQ outline before design kicks off.</p>",
            estimate: 2,
            id: T16,
            key: "TASK-16",
            labelIds: [LABEL_CONTENT],
            position: 1,
            priority: "low",
            projectId: PROJ_PLAIN_ID,
            status: "todo",
            title: "Pricing FAQ outline",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-08-02T09:00:00.000Z",
            description:
                "<p>Collect logos and screenshots for outbound press notes.</p>",
            estimate: 5,
            id: T14,
            key: "TASK-14",
            labelIds: [LABEL_CONTENT],
            position: 0,
            priority: "low",
            projectId: PROJ_PLAIN_ID,
            status: "in_progress",
            title: "Press kit asset list",
            type: "task",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-08-02T16:00:00.000Z",
            deadline: "2026-08-12",
            description:
                "<p>Wireframe-ready sections for the product story page.</p>",
            estimate: 8,
            id: T17,
            key: "TASK-17",
            labelIds: [LABEL_DESIGN],
            position: 1,
            priority: "medium",
            projectId: PROJ_PLAIN_ID,
            status: "in_progress",
            title: "Product story wireframes",
            type: "story",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-08-03T14:00:00.000Z",
            deadline: "2026-08-06",
            description:
                "<p>Accordion fails to expand below the sm breakpoint.</p>",
            id: T15,
            key: "BUG-15",
            labelIds: [LABEL_DESIGN],
            position: 0,
            priority: "high",
            projectId: PROJ_PLAIN_ID,
            status: "in_review",
            title: "Broken FAQ accordion on mobile",
            type: "bug",
        },
        {
            assignee: ACTOR,
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-07-28T10:00:00.000Z",
            description:
                "<p>Approved brand tokens for the marketing site palette.</p>",
            estimate: 2,
            id: T18,
            key: "TASK-18",
            labelIds: [LABEL_DESIGN],
            position: 0,
            priority: "medium",
            projectId: PROJ_PLAIN_ID,
            status: "done",
            title: "Brand color token pass",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_PLAIN_ID,
            createdAt: "2026-07-25T09:00:00.000Z",
            description:
                "<p>Stakeholder interview notes synthesized into messaging pillars.</p>",
            estimate: 5,
            id: T19,
            key: "TASK-19",
            labelIds: [LABEL_CONTENT],
            position: 1,
            priority: "low",
            projectId: PROJ_PLAIN_ID,
            status: "done",
            title: "Messaging pillars from interviews",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-08-05T10:00:00.000Z",
            description:
                "<p>Hover and pressed states for the Demo chip on the Parent Task.</p>",
            id: T20,
            key: "TASK-20",
            parentId: T06,
            position: 3,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            status: "todo",
            title: "Demo chip hover states",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-08-05T11:00:00.000Z",
            description: "<p>Tooltip copy for the Demo chip.</p>",
            id: T21,
            key: "TASK-21",
            parentId: T06,
            position: 2,
            priority: "low",
            projectId: PROJ_GIT_ID,
            status: "done",
            title: "Demo chip tooltip copy",
            type: "task",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-18T09:00:00.000Z",
            description:
                "<p>Everything a visitor needs to try PlotOps without an account.</p>",
            epicColor: "purple",
            id: EPIC_GUEST,
            key: "EPIC-22",
            position: 100,
            priority: "high",
            projectId: PROJ_GIT_ID,
            status: "in_progress",
            title: "Guest Mode demo",
            type: "epic",
        },
        {
            author: ACTOR,
            boardId: BOARD_GIT_ID,
            createdAt: "2026-07-18T10:00:00.000Z",
            description:
                "<p>Branches, pull requests, and CI fixtures for the demo repo.</p>",
            epicColor: "teal",
            id: EPIC_GIT,
            key: "EPIC-23",
            position: 101,
            priority: "medium",
            projectId: PROJ_GIT_ID,
            status: "todo",
            title: "Git integration fixtures",
            type: "epic",
        },
    ],
    taskWatchers: [],
    teams: [
        {
            createdAt: "2026-07-15T10:00:00.000Z",
            id: TEAM_ID,
            name: "PlotOps Demo Team",
            ownerId: GUEST_SEED_ACTOR_ID,
            updatedAt: "2026-08-03T10:00:00.000Z",
        },
    ],
};

/**
 * Repositories the Guest's fake GitHub account sees in the repo pickers
 * (Create Project, Settings → Repositories). The first two are linked to
 * «Web + API»; the rest stay free to link.
 */
export const GUEST_DEMO_GITHUB_REPOS: readonly GuestGitHubRepo[] = [
    {
        defaultBranch: REPO_WEB.defaultBranch,
        description: "React SPA — the Board, drawer and CI/CD screens.",
        fullName: REPO_WEB.fullName,
        htmlUrl: REPO_WEB.htmlUrl,
        id: REPO_WEB.githubRepoId,
        isPrivate: false,
        name: "web",
    },
    {
        defaultBranch: REPO_API.defaultBranch,
        description: "Supabase migrations, RPCs and Edge Functions.",
        fullName: REPO_API.fullName,
        htmlUrl: REPO_API.htmlUrl,
        id: REPO_API.githubRepoId,
        isPrivate: false,
        name: "api",
    },
    {
        defaultBranch: "main",
        description: "Expo client for iOS and Android.",
        fullName: "plotops-demo/mobile",
        htmlUrl: "https://github.com/plotops-demo/mobile",
        id: 999_000_003,
        isPrivate: false,
        name: "mobile",
    },
    {
        defaultBranch: "main",
        description: "Product docs site.",
        fullName: "plotops-demo/docs",
        htmlUrl: "https://github.com/plotops-demo/docs",
        id: 999_000_004,
        isPrivate: false,
        name: "docs",
    },
    {
        defaultBranch: "main",
        description: "Terraform and deploy scripts.",
        fullName: "plotops-demo/infra",
        htmlUrl: "https://github.com/plotops-demo/infra",
        id: 999_000_005,
        isPrivate: true,
        name: "infra",
    },
    {
        defaultBranch: "main",
        description: "Shared UI components and tokens.",
        fullName: "plotops-demo/design-system",
        htmlUrl: "https://github.com/plotops-demo/design-system",
        id: 999_000_006,
        isPrivate: false,
        name: "design-system",
    },
    {
        defaultBranch: "main",
        description: "Marketing landing page.",
        fullName: "plotops-demo/landing",
        htmlUrl: "https://github.com/plotops-demo/landing",
        id: 999_000_007,
        isPrivate: false,
        name: "landing",
    },
];

/** Deep-clone the canonical seed for a new or reset Guest Session sandbox. */
export function cloneGuestDemoSeed(): GuestSandbox {
    return structuredClone(GUEST_DEMO_SEED);
}
