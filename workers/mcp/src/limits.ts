/**
 * Caps on what one MCP call takes and returns.
 *
 * A list or text a tool returns capped says it was cut (total, has_more or
 * next_offset) and names the tool and offset that read the rest: nothing past
 * a cap is out of reach, PostgREST's max_rows (1000 rows) included.
 */
export const MAX_MCP_BODY_BYTES = 256 * 1024;
export const MAX_SEARCH_LENGTH = 200;
export const MAX_LIST_LIMIT = 100;
export const DEFAULT_LIST_LIMIT = 40;
export const MAX_TITLE_LENGTH = 255;
export const MAX_DESCRIPTION_LENGTH = 131_072;
export const MAX_COMMENT_LENGTH = 32_768;
/** Custom field value cap — matches the DB check (ADR 0024). */
export const MAX_CUSTOM_FIELD_VALUE_LENGTH = 8192;

/** Furthest a paged list (list_sprints, list_tasks) reads with offset. */
export const MAX_LIST_OFFSET = 10_000;

/** A list's limit: the one given (its input bounds it), else DEFAULT_LIST_LIMIT. */
export function listLimitOf(raw: unknown): number {
    return typeof raw === "number" ? raw : DEFAULT_LIST_LIMIT;
}

/** A list's offset: the one given (its input bounds it), else 0. */
export function listOffsetOf(raw: unknown): number {
    return typeof raw === "number" ? raw : 0;
}

export function utf8ByteLength(value: string): number {
    return new TextEncoder().encode(value).byteLength;
}

/**
 * What bounds one get_task result, to keep it under what MCP clients take in
 * one tool result (Claude Code: 25 000 tokens): the description shows its
 * first TASK_TEXT_PAGE_LENGTH characters; comments are the newest TASK_COMMENT_PAGE_SIZE, each body at
 * most COMMENT_PREVIEW_LENGTH and all together at most COMMENT_PREVIEW_BUDGET,
 * spent newest first; Custom fields are at most 10 per Project (DB) with each
 * value at most CUSTOM_FIELD_PREVIEW_LENGTH; subtasks and epic_tasks are at
 * most MAX_LIST_LIMIT each. get_task_text reads clipped text on in pages and
 * list_comments reads older comments, so nothing is out of reach.
 *
 * Not bounded: images (one per <img> in the description and the comments
 * shown), links, labels, watchers and task.git_links grow with what the Task
 * holds.
 */
export const TASK_TEXT_PAGE_LENGTH = 16_000;
export const COMMENT_PREVIEW_LENGTH = 4000;
export const COMMENT_PREVIEW_BUDGET = 16_000;
export const TASK_COMMENT_PAGE_SIZE = 20;
export const CUSTOM_FIELD_PREVIEW_LENGTH = 500;
