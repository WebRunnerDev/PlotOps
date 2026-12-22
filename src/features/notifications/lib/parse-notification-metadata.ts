import { z } from "zod";

import type {
    AssigneeChangeMetadata,
    AssignmentMetadata,
    AuthorChangeMetadata,
    BoardMoveMetadata,
    CommentMetadata,
    DeadlineChangeMetadata,
    MentionMetadata,
    NotificationMetadata,
    PriorityChangeMetadata,
    StatusChangeMetadata,
    SubtaskChangeMetadata,
} from "@/features/notifications/model/types";

/**
 * Notification `metadata` is jsonb written by SQL triggers and the Guest seed,
 * so its shape is checked here, by `kind`, before the app reads it. Every
 * schema is loose: keys it does not name (the Actor snapshot a Guest row
 * carries on any kind) pass through, since `resolveNotificationActor` reads
 * them.
 */

const reference = z.object({ id: z.string(), name: z.string() });
const changeSource = z.enum(["app", "github_webhook"]).optional();

const metadataSchemas = {
    assignee_change: z.looseObject({
        assignee: reference.nullish(),
        audience: z.literal("previous_assignee").optional(),
        previousAssignee: reference.nullish(),
        source: changeSource,
    }) satisfies z.ZodType<AssigneeChangeMetadata>,
    assignment: z.looseObject({
        assignee: reference.optional(),
        previousAssignee: reference.nullish(),
        source: changeSource,
    }) satisfies z.ZodType<AssignmentMetadata>,
    author_change: z.looseObject({
        author: reference,
        previousAuthor: reference.nullish(),
        source: changeSource,
    }) satisfies z.ZodType<AuthorChangeMetadata>,
    board_move: z.looseObject({
        fromBoard: reference,
        fromStatus: reference.nullish(),
        source: changeSource,
        toBoard: reference,
        toStatus: reference.nullish(),
    }) satisfies z.ZodType<BoardMoveMetadata>,
    comment: z.looseObject({
        commentId: z.string(),
        source: changeSource,
    }) satisfies z.ZodType<CommentMetadata>,
    deadline_change: z.looseObject({
        from: z.string().nullable(),
        source: changeSource,
        to: z.string().nullable(),
    }) satisfies z.ZodType<DeadlineChangeMetadata>,
    mention: z.looseObject({
        actor: reference.optional(),
        commentId: z.string().optional(),
        source: z.enum(["comment", "description"]),
    }) satisfies z.ZodType<MentionMetadata>,
    priority_change: z.looseObject({
        from: z.string(),
        source: changeSource,
        to: z.string(),
    }) satisfies z.ZodType<PriorityChangeMetadata>,
    status_change: z.looseObject({
        from: reference,
        source: changeSource,
        to: reference,
    }) satisfies z.ZodType<StatusChangeMetadata>,
    subtask_change: z.looseObject({
        action: z.enum(["closed", "created"]),
        source: changeSource,
        subtaskKey: z.string(),
    }) satisfies z.ZodType<SubtaskChangeMetadata>,
};

type MetadataKind = keyof typeof metadataSchemas;

type MetadataOf<K extends MetadataKind> = z.infer<(typeof metadataSchemas)[K]>;

/**
 * The metadata of a Notification of `kind`, or `{}` plus the shared fields
 * (Actor, source) when it does not match that kind's shape. Kinds without a
 * shape of their own keep any object as it is.
 */
export function parseNotificationMetadata(
    kind: string,
    raw: unknown
): NotificationMetadata {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    if (!isMetadataKind(kind)) return raw as Record<string, unknown>;

    const parsed = metadataSchemas[kind].safeParse(raw);
    if (parsed.success) return parsed.data;

    return sharedFields(raw);
}

/**
 * Metadata already parsed at the boundary, read as its kind's shape; undefined
 * when the row did not match it (the caller shows the plain copy).
 */
export function readNotificationMetadata<K extends MetadataKind>(
    kind: K,
    metadata: NotificationMetadata
): MetadataOf<K> | undefined {
    const parsed = metadataSchemas[kind].safeParse(metadata);
    return parsed.success ? (parsed.data as MetadataOf<K>) : undefined;
}

function isMetadataKind(kind: string): kind is MetadataKind {
    return Object.hasOwn(metadataSchemas, kind);
}

/** What any kind may carry, each kept only when well-formed: who caused it and where it came from. */
function sharedFields(raw: object): Record<string, unknown> {
    const { actor, source } = raw as { actor?: unknown; source?: unknown };
    const shared: Record<string, unknown> = {};
    const parsedActor = reference.safeParse(actor);
    if (parsedActor.success) shared.actor = parsedActor.data;
    const parsedSource = changeSource.safeParse(source);
    if (parsedSource.success && parsedSource.data) {
        shared.source = parsedSource.data;
    }
    return shared;
}
