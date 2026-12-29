import type { ToolContext } from "./tool-io.ts";

import { taskMediaPathFromUrl } from "../../../src/features/tasks/lib/task-media-path.ts";
import {
    COMMENT_PREVIEW_BUDGET,
    COMMENT_PREVIEW_LENGTH,
    CUSTOM_FIELD_PREVIEW_LENGTH,
    TASK_COMMENT_PAGE_SIZE,
    TASK_TEXT_PAGE_LENGTH,
} from "./limits.ts";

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

export const CLIPPED_NOTICE =
    "Some text is clipped: task.description_clipped / comments[].body_clipped / custom_fields[].value_clipped give its length and next_offset. Read the rest with get_task_text (task_id; comment_id for a comment, field_id for a Custom field; offset = next_offset), page by page until next_offset is null.";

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
 * Comment bodies in page order (newest first), each clipped to
 * COMMENT_PREVIEW_LENGTH and all together to COMMENT_PREVIEW_BUDGET, so the
 * budget goes to the newest comments.
 */
export function clipComments<C extends { body: string }>(comments: C[]) {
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

export function commentImages(
    comments: { body: string; id: string }[]
): TaskImage[] {
    return comments.flatMap((comment) => imagesIn(comment.body, comment.id));
}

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
 * End of the page of at most `max` characters from `offset`. It backs off so
 * a page never splits a tag, an entity or a surrogate pair, even when that
 * leaves the page empty (a get_task preview is then empty, next_offset 0);
 * pages read on from each end join into the text.
 */
export function pageEnd(text: string, offset: number, max: number): number {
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

function isHighSurrogate(code: number | undefined): boolean {
    return code !== undefined && code >= 0xd8_00 && code <= 0xdb_ff;
}

/** For get_task's description: how its content reads and what to call next. */
export const TASK_CONTENT_DESCRIPTION = `The description and comment bodies are the stored editor HTML (tables, code blocks, checklists, mentions and task mentions as written); Custom field values are the stored text. comments holds the newest ${TASK_COMMENT_PAGE_SIZE} comments, newest first; comments_page gives total and next_offset (null when all are shown): read older ones with list_comments. Long text is clipped: the description to ${TASK_TEXT_PAGE_LENGTH} characters, a comment to ${COMMENT_PREVIEW_LENGTH} and the comments together to ${COMMENT_PREVIEW_BUDGET} (newest first, so older ones may come back empty), a Custom field value to ${CUSTOM_FIELD_PREVIEW_LENGTH}. task.description_clipped / comments[].body_clipped / custom_fields[].value_clipped give length and next_offset, and clipped_notice says so; read the rest with get_task_text. images lists every <img> of the description (comment_id null) and of the comments shown, clipped parts included: source plotops → get_task_image with its src; source external → another site's image, open its src with your own web tools.`;

/** For create_task, update_task and restore_task, which return the Task. */
export const TASK_ECHO_DESCRIPTION = `A description longer than ${TASK_TEXT_PAGE_LENGTH} characters comes back clipped as in get_task (task.description_clipped; read the rest with get_task_text).`;
