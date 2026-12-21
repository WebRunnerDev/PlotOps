export const MAX_MCP_BODY_BYTES = 256 * 1024;
export const MAX_SEARCH_LENGTH = 200;
export const MAX_LIST_LIMIT = 100;
export const DEFAULT_LIST_LIMIT = 40;
export const MAX_TITLE_LENGTH = 255;
export const MAX_DESCRIPTION_LENGTH = 131_072;
export const MAX_COMMENT_LENGTH = 32_768;
/** Custom field value cap — matches the DB check (ADR 0024). */
export const MAX_CUSTOM_FIELD_VALUE_LENGTH = 8192;

export function clampLimit(raw: number | undefined): number {
    if (raw == undefined || !Number.isFinite(raw)) return DEFAULT_LIST_LIMIT;
    return Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(raw)));
}

export function clampOffset(raw: number | undefined): number {
    if (raw == undefined || !Number.isFinite(raw)) return 0;
    return Math.min(10_000, Math.max(0, Math.trunc(raw)));
}

export function utf8ByteLength(value: string): number {
    return new TextEncoder().encode(value).byteLength;
}

/**
 * get_task stays well under what MCP clients take in one tool result (Claude
 * Code: 25 000 tokens), even for HTML in Cyrillic: the description shows its
 * first page, each comment at most COMMENT_PREVIEW_LENGTH, all comments
 * together COMMENT_PREVIEW_BUDGET. get_task_text reads the rest in pages.
 */
export const TASK_TEXT_PAGE_LENGTH = 16_000;
export const COMMENT_PREVIEW_LENGTH = 4000;
export const COMMENT_PREVIEW_BUDGET = 16_000;
/** The app's upload cap for a Task image (upload-task-media.ts). */
export const MAX_TASK_IMAGE_BYTES = 5 * 1024 * 1024;
