import { z } from "zod";

/**
 * What Guest Mode needs of a stored session to read it without crashing: ids,
 * names and the lists it walks. Open values (a Task type, a colour) stay
 * plain strings: a session refused here ends the visitor's demo, so the
 * schema must accept every `GuestSandbox` the app can write
 * (`guest-session-schema.test.ts` checks the types).
 */
const text = z.string();

const person = z.object({ id: text, name: text });

export const guestSandboxSchema = z.object({
    activity: z.array(
        z.object({
            createdAt: text,
            id: text,
            metadata: z.object({ changes: z.array(z.unknown()) }),
            taskId: text,
        })
    ),
    boards: z.array(
        z.object({
            allowedHeadPatterns: z.array(text),
            columns: z.array(
                z.object({ id: text, name: text, position: z.number() })
            ),
            id: text,
            name: text,
            position: z.number(),
            projectId: text,
            repositoryBaseBranches: z.array(
                z.object({ baseBranch: text, repositoryId: text })
            ),
        })
    ),
    comments: z.array(
        z.object({
            author: person.nullish(),
            body: text,
            createdAt: text,
            id: text,
            taskId: text,
        })
    ),
    customFieldDefinitions: z.array(
        z.object({
            appliesTo: z.array(text),
            id: text,
            name: text,
            position: z.number(),
            projectId: text,
        })
    ),
    customFieldValues: z.array(
        z.object({ fieldId: text, taskId: text, value: text })
    ),
    labels: z.array(
        z.object({ color: text, id: text, name: text, projectId: text })
    ),
    lastTaskNumbers: z.record(text, z.number()).optional(),
    notifications: z.array(
        z.object({
            createdAt: text,
            id: text,
            kind: text,
            metadata: z.record(text, z.unknown()),
            projectId: text,
            taskId: text,
        })
    ),
    projects: z.array(
        z.object({
            id: text,
            name: text,
            repositories: z.array(
                z.object({ defaultBranch: text, fullName: text, id: text })
            ),
            slug: text,
            teamId: text,
        })
    ),
    savedFilters: z
        .array(
            z.object({
                id: text,
                name: text,
                projectId: text,
                search: z.record(text, text),
            })
        )
        .optional(),
    sprints: z.array(
        z.object({
            boardId: text,
            committedTaskIds: z.array(text),
            completedTaskIds: z.array(text),
            id: text,
            name: text,
            projectId: text,
            state: text,
        })
    ),
    statusChanges: z
        .array(
            z.object({
                boardId: text,
                changedAt: text,
                id: text,
                taskId: text,
                toStatus: text,
            })
        )
        .optional(),
    taskLinks: z.array(
        z.object({
            id: text,
            kind: text,
            sourceTaskId: text,
            targetTaskId: text,
        })
    ),
    tasks: z.array(
        z.object({
            assignee: person.nullish(),
            author: person.nullish(),
            boardId: text,
            createdAt: text,
            gitLinks: z.array(z.object({ repositoryId: text })).nullish(),
            id: text,
            key: text,
            labelIds: z.array(text).nullish(),
            position: z.number(),
            projectId: text,
            status: text,
            title: text,
            type: text,
        })
    ),
    taskWatchers: z.array(z.object({ taskId: text, userId: text })).optional(),
    teams: z.array(z.object({ id: text, name: text, ownerId: text })),
});

export const storedGuestSessionSchema = z.object({
    identity: z.object({ firstName: text, lastName: text, username: text }),
    sandbox: guestSandboxSchema,
});
