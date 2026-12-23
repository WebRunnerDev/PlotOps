/**
 * Where a Task image lives: the private `task-media` Storage bucket. Pure, so
 * the MCP worker (workers/mcp) reads the same URL forms as the web app.
 */
export const TASK_MEDIA_BUCKET = "task-media";

/** The largest Task image the app uploads, and the MCP server hands out. */
export const TASK_MEDIA_MAX_BYTES = 5 * 1024 * 1024;

// `public` is the form from before the bucket went private, still found in
// stored HTML; `sign` covers a signed URL that was copied into content.
const TASK_MEDIA_URL =
    /\/storage\/v1\/object\/(?:authenticated|public|sign)\/task-media\/([^?#]+)/;

/** The object path of a task-media URL, or `null` for any other URL. */
export function taskMediaPathFromUrl(url: string): null | string {
    const encodedPath = TASK_MEDIA_URL.exec(url)?.[1];
    if (encodedPath === undefined) return null;
    try {
        return decodeURIComponent(encodedPath);
    } catch {
        return null;
    }
}
