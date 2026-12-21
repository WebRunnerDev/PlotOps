import { Buffer } from "node:buffer";

import {
    TASK_MEDIA_BUCKET,
    TASK_MEDIA_MAX_BYTES,
    taskMediaPathFromUrl,
} from "../../../src/features/tasks/lib/task-media-path.ts";
import {
    COMMENT_PREVIEW_BUDGET,
    COMMENT_PREVIEW_LENGTH,
    CUSTOM_FIELD_PREVIEW_LENGTH,
    TASK_COMMENT_PAGE_SIZE,
    TASK_TEXT_PAGE_LENGTH,
} from "./limits.ts";
import {
    jsonText,
    optionalUuid,
    requireString,
    requireUuid,
    type ToolContext,
    type ToolDefinition,
    ToolInputError,
    type ToolResult,
} from "./tool-io.ts";

/**
 * Everything a Task's description and comments hold reaches an agent: the
 * stored HTML as is (tables, code blocks, checklists, mentions), long text in
 * pages (get_task clips, get_task_text reads on), and images from the private
 * `task-media` bucket as MCP image blocks, read with the caller's own
 * permissions (Storage RLS), never as a URL handed out.
 */

/** Where the rest of a clipped text starts: pass it to get_task_text. */
type ClipMarker = { length: number; next_offset: number };

type TaskImage = {
    alt: null | string;
    /** null: the image is in the description. */
    comment_id: null | string;
    /** plotops: get_task_image shows it; external: another site's image. */
    source: "external" | "plotops";
    src: string;
};

const CLIPPED_NOTICE =
    "Some text is clipped: task.description_clipped / comments[].body_clipped / custom_fields[].value_clipped give its length and next_offset. Read the rest with get_task_text (task_id; comment_id for a comment, field_id for a Custom field; offset = next_offset), page by page until next_offset is null.";

const EXTERNAL_IMAGE_HINT =
    "src is not a PlotOps Task image (get_task lists those with source plotops). PlotOps does not fetch other sites: open an external image's src with your own web tools.";

const IMAGE_NOT_READABLE = "Image not found, or you cannot view its Task";

const IMAGE_TYPES: Record<string, string> = {
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
};

const IMG_TAG = /<img\b[^>]*>/gi;
// A value in double quotes, single quotes or none (HTML allows all three).
const SRC_ATTRIBUTE = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<=>`]+))/i;
const ALT_ATTRIBUTE = /\salt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<=>`]+))/i;
const HTML_ENTITY = /&(amp|quot|#39|lt|gt);/g;
const ENTITY_TEXT: Record<string, string> = {
    "#39": "'",
    amp: "&",
    gt: ">",
    lt: "<",
    quot: '"',
};
/** The longest entity a page end backs off from (`&#x1F600;`). */
const MAX_ENTITY_LENGTH = 10;

export const COMMENT_SELECT =
    "id, task_id, parent_id, body, author_id, created_at, updated_at";

type CommentPage<C> = {
    page: { next_offset: null | number; offset: number; total: number };
    rows: C[];
};

/**
 * One page of a Task's comments, newest first: TASK_COMMENT_PAGE_SIZE from
 * `offset`, with the total count so no comment is cut off unseen.
 */
export async function loadCommentPage(
    taskId: string,
    offset: number,
    context: ToolContext
) {
    const { count, data, error } = await context.supabase
        .from("task_comments")
        .select(COMMENT_SELECT, { count: "exact" })
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .range(offset, offset + TASK_COMMENT_PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const total = count ?? offset + rows.length;
    const next = offset + TASK_COMMENT_PAGE_SIZE;
    return {
        page: { next_offset: next < total ? next : null, offset, total },
        rows,
    };
}

/**
 * get_task's view of the description and comments: each body clipped to its
 * share of the result, a marker on every clipped one, and every image of the
 * description and of the comments on the page (clipped parts included).
 */
export function taskContentOf<
    T extends { description: null | string },
    C extends { body: string; id: string },
    F extends { value: null | string },
>(task: T, comments: CommentPage<C>, customFields: F[]) {
    const clippedTask = taskPreviewOf(task);
    const clippedComments = clipComments(comments.rows);
    const clippedFields = customFields.map((field) => {
        const value = clip(field.value ?? "", CUSTOM_FIELD_PREVIEW_LENGTH);
        return value.marker
            ? { ...field, value: value.text, value_clipped: value.marker }
            : field;
    });
    const isClipped =
        "description_clipped" in clippedTask ||
        clippedComments.some((comment) => "body_clipped" in comment) ||
        clippedFields.some((field) => "value_clipped" in field);

    return {
        ...(isClipped ? { clipped_notice: CLIPPED_NOTICE } : {}),
        comments: clippedComments,
        comments_page: comments.page,
        custom_fields: clippedFields,
        images: [
            ...imagesIn(task.description ?? "", null),
            ...commentImages(comments.rows),
        ],
        task: clippedTask,
    };
}

/**
 * A Task row as tools return it: a description past TASK_TEXT_PAGE_LENGTH
 * shows its first page with `description_clipped` (get_task_text reads on).
 */
export function taskPreviewOf<T extends { description: null | string }>(
    task: T
) {
    const description = clip(task.description ?? "", TASK_TEXT_PAGE_LENGTH);
    return description.marker
        ? {
              ...task,
              description: description.text,
              description_clipped: description.marker,
          }
        : task;
}

function attributeOf(tag: string, pattern: RegExp): null | string {
    const match = pattern.exec(tag);
    const raw = match?.[1] ?? match?.[2] ?? match?.[3];
    return raw === undefined
        ? null
        : raw.replaceAll(HTML_ENTITY, (_entity, name: string) => {
              return ENTITY_TEXT[name] ?? "";
          });
}

/**
 * Node's encoder (nodejs_compat): a 5 MB image in about 1 ms, where a
 * String.fromCodePoint + btoa loop takes some 270 ms, far over the Workers
 * Free CPU limit (10 ms).
 */
function base64Of(bytes: Uint8Array): string {
    return Buffer.from(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength
    ).toString("base64");
}

function clip(
    text: string,
    max: number
): { marker?: ClipMarker; text: string } {
    const end = pageEnd(text, 0, max);
    if (end === text.length) return { text };
    return {
        marker: { length: text.length, next_offset: end },
        text: text.slice(0, end),
    };
}

/**
 * Comment bodies in page order (newest first), each clipped to
 * COMMENT_PREVIEW_LENGTH and all together to COMMENT_PREVIEW_BUDGET, so the
 * budget goes to the newest comments.
 */
function clipComments<C extends { body: string }>(comments: C[]) {
    let budget = COMMENT_PREVIEW_BUDGET;
    return comments.map((comment) => {
        const body = clip(
            comment.body,
            Math.min(COMMENT_PREVIEW_LENGTH, budget)
        );
        budget -= body.text.length;
        return body.marker
            ? { ...comment, body: body.text, body_clipped: body.marker }
            : comment;
    });
}

function commentImages(comments: { body: string; id: string }[]): TaskImage[] {
    return comments.flatMap((comment) => imagesIn(comment.body, comment.id));
}

async function getTaskImage(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const src = requireString(arguments_.src, "src");
    const path = taskMediaPathFromUrl(src);
    if (path === null) throw new ToolInputError(EXTERNAL_IMAGE_HINT);

    const { data, error } = await context.supabase.storage
        .from(TASK_MEDIA_BUCKET)
        .download(path);
    if (error || !data) throw new Error(IMAGE_NOT_READABLE);
    if (data.size > TASK_MEDIA_MAX_BYTES) {
        throw new Error(
            `Image is ${data.size} bytes, over the ${TASK_MEDIA_MAX_BYTES}-byte cap for Task images`
        );
    }
    const mimeType = imageTypeOf(data.type, path);
    if (!mimeType) {
        throw new Error(
            "Not an image type PlotOps shows (png, jpeg, gif, webp)"
        );
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    return {
        images: [{ data: base64Of(bytes), mimeType }],
        text: jsonText({ bytes: bytes.length, mime_type: mimeType, src }),
    };
}

async function getTaskText(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const commentId = optionalUuid(arguments_.comment_id, "comment_id");
    const fieldId = optionalUuid(arguments_.field_id, "field_id");
    if (commentId && fieldId) {
        throw new ToolInputError("Pass comment_id or field_id, not both");
    }
    const offset = offsetOf(arguments_.offset);
    const text = await storedText(taskId, { commentId, fieldId }, context);
    // A page of get_task_text always moves on: inside one tag longer than a
    // page (say an inline data: image) it ends at the page length.
    const safeEnd = pageEnd(text, offset, TASK_TEXT_PAGE_LENGTH);
    const end =
        safeEnd > offset
            ? safeEnd
            : Math.min(text.length, offset + TASK_TEXT_PAGE_LENGTH);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            comment_id: commentId ?? null,
            field_id: fieldId ?? null,
            length: text.length,
            next_offset: end < text.length ? end : null,
            offset,
            task_id: taskId,
            text: text.slice(offset, end),
        }),
    };
}

function imagesIn(html: string, commentId: null | string): TaskImage[] {
    const images: TaskImage[] = [];
    for (const [tag] of html.matchAll(IMG_TAG)) {
        const src = attributeOf(tag, SRC_ATTRIBUTE);
        if (!src) continue;
        const source =
            taskMediaPathFromUrl(src) === null ? "external" : "plotops";
        // data: and blob: sources are not shown by the app either.
        if (source === "external" && !/^https?:\/\//i.test(src)) continue;
        images.push({
            alt: attributeOf(tag, ALT_ATTRIBUTE) || null,
            comment_id: commentId,
            source,
            src,
        });
    }
    return images;
}

function imageTypeOf(storedType: string, path: string): null | string {
    const extension = path.split(".").pop()?.toLowerCase() ?? "";
    const allowed = new Set(Object.values(IMAGE_TYPES));
    if (allowed.has(storedType)) return storedType;
    return IMAGE_TYPES[extension] ?? null;
}

function isHighSurrogate(code: number | undefined): boolean {
    return code !== undefined && code >= 0xd8_00 && code <= 0xdb_ff;
}

async function listComments(
    arguments_: Record<string, unknown>,
    context: ToolContext
): Promise<ToolResult> {
    const taskId = requireUuid(arguments_.task_id, "task_id");
    const offset = offsetOf(arguments_.offset);
    const { page, rows } = await loadCommentPage(taskId, offset, context);
    const comments = clipComments(rows);
    const isClipped = comments.some((comment) => "body_clipped" in comment);
    return {
        resourceId: taskId,
        resourceType: "task",
        text: jsonText({
            ...(isClipped ? { clipped_notice: CLIPPED_NOTICE } : {}),
            comments,
            images: commentImages(rows),
            ...page,
            task_id: taskId,
        }),
    };
}

function offsetOf(value: unknown): number {
    if (value == undefined) return 0;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new ToolInputError(
            "offset must be a whole number of characters, 0 or more (next_offset from get_task)"
        );
    }
    return value;
}

/**
 * End of the page of at most `max` characters from `offset`. It backs off so
 * a page never splits a tag, an entity or a surrogate pair, even when that
 * leaves the page empty (a get_task preview is then empty, next_offset 0);
 * pages read on from each end join into the text.
 */
function pageEnd(text: string, offset: number, max: number): number {
    const hardEnd = Math.min(text.length, offset + Math.max(0, max));
    if (hardEnd >= text.length || hardEnd <= offset) return hardEnd;

    const page = text.slice(offset, hardEnd);
    let length = page.length;
    const tagStart = page.lastIndexOf("<");
    if (tagStart > page.lastIndexOf(">")) length = tagStart;
    const entityStart = page.lastIndexOf("&", length - 1);
    if (
        entityStart !== -1 &&
        length - entityStart <= MAX_ENTITY_LENGTH &&
        !page.slice(entityStart, length).includes(";")
    ) {
        length = entityStart;
    }
    if (isHighSurrogate(page.codePointAt(length - 1))) length -= 1;
    return offset + Math.max(0, length);
}

async function storedText(
    taskId: string,
    { commentId, fieldId }: { commentId?: string; fieldId?: string },
    context: ToolContext
): Promise<string> {
    if (fieldId) {
        const { data, error } = await context.supabase
            .from("task_custom_field_values")
            .select("field_id, value")
            .eq("task_id", taskId)
            .eq("field_id", fieldId)
            .limit(1);
        if (error) throw new Error(error.message);
        const field = data?.[0];
        if (!field) throw new Error("Custom field has no value on this Task");
        return field.value;
    }
    if (commentId) {
        const { data, error } = await context.supabase
            .from("task_comments")
            .select("id, body")
            .eq("id", commentId)
            .eq("task_id", taskId)
            .limit(1);
        if (error) throw new Error(error.message);
        const comment = data?.[0];
        if (!comment) throw new Error("Comment not found on this Task");
        return comment.body;
    }
    const { data, error } = await context.supabase
        .from("tasks")
        .select("id, description")
        .eq("id", taskId)
        .limit(1);
    if (error) throw new Error(error.message);
    const task = data?.[0];
    if (!task) throw new Error("Task not found");
    return task.description ?? "";
}

/** For get_task's description: how its content reads and what to call next. */
export const TASK_CONTENT_DESCRIPTION = `The description and comment bodies are the stored editor HTML (tables, code blocks, checklists, mentions and task mentions as written); Custom field values are the stored text. comments holds the newest ${TASK_COMMENT_PAGE_SIZE} comments, newest first; comments_page gives total and next_offset (null when all are shown): read older ones with list_comments. Long text is clipped: the description to ${TASK_TEXT_PAGE_LENGTH} characters, a comment to ${COMMENT_PREVIEW_LENGTH} and the comments together to ${COMMENT_PREVIEW_BUDGET} (newest first, so older ones may come back empty), a Custom field value to ${CUSTOM_FIELD_PREVIEW_LENGTH}. task.description_clipped / comments[].body_clipped / custom_fields[].value_clipped give length and next_offset, and clipped_notice says so; read the rest with get_task_text. images lists every <img> of the description (comment_id null) and of the comments shown, clipped parts included: source plotops → get_task_image with its src; source external → another site's image, open its src with your own web tools.`;

/** For create_task, update_task and restore_task, which return the Task. */
export const TASK_ECHO_DESCRIPTION = `A description longer than ${TASK_TEXT_PAGE_LENGTH} characters comes back clipped as in get_task (task.description_clipped; read the rest with get_task_text).`;

export const TASK_CONTENT_TOOLS: ToolDefinition[] = [
    {
        description: `Read a Task's comments, newest first, ${TASK_COMMENT_PAGE_SIZE} per page from offset, clipped as get_task clips them (body_clipped: read on with get_task_text), with the images of that page's comments. get_task shows the first page: start at its comments_page.next_offset and pass each page's next_offset until it is null; total counts every comment.`,
        handler: listComments,
        inputSchema: {
            additionalProperties: false,
            properties: {
                offset: {
                    description:
                        "Comments to skip, newest first (next_offset); default 0",
                    minimum: 0,
                    type: "integer",
                },
                task_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "list_comments",
        readOnly: true,
    },
    {
        description: `Read a Task's description, one comment's body (comment_id) or one Custom field value (field_id) as stored, in pages of up to ${TASK_TEXT_PAGE_LENGTH} characters from offset. Start at the next_offset get_task or list_comments gave in description_clipped / body_clipped / value_clipped, then pass each page's next_offset until it is null; the pages join into the exact stored text.`,
        handler: getTaskText,
        inputSchema: {
            additionalProperties: false,
            properties: {
                comment_id: {
                    description:
                        "A comment's id from get_task or list_comments; omit for the description",
                    type: "string",
                },
                field_id: {
                    description:
                        "A Custom field's field_id from get_task custom_fields; omit for the description",
                    type: "string",
                },
                offset: {
                    description:
                        "Character offset to start at (next_offset); default 0",
                    minimum: 0,
                    type: "integer",
                },
                task_id: { type: "string" },
            },
            required: ["task_id"],
            type: "object",
        },
        name: "get_task_text",
        readOnly: true,
    },
    {
        description:
            "Show an image from a Task's description or comments: pass a src from get_task images with source plotops. Returns the image itself (png, jpeg, gif or webp, up to 5 MB), read with your permissions; PlotOps hands out no image URL. An external image (source external) is not fetched here: open its src with your own web tools.",
        handler: getTaskImage,
        inputSchema: {
            additionalProperties: false,
            properties: {
                src: {
                    description: "The image's src from get_task images",
                    type: "string",
                },
            },
            required: ["src"],
            type: "object",
        },
        name: "get_task_image",
        readOnly: true,
    },
];
