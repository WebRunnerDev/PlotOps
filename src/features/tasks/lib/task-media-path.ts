/**
 * Where a Task image lives: the private `task-media` Storage bucket. Pure, so
 * the MCP worker (workers/mcp) reads the same URL forms as the web app.
 */
export const TASK_MEDIA_BUCKET = "task-media";

// `public` is the form from before the bucket went private, still found in
// stored HTML; `sign` covers a signed URL that was copied into content.
const TASK_MEDIA_URL =
    /\/storage\/v1\/object\/(?:authenticated|public|sign)\/task-media\/([^?#]+)/;

/** The object path of a task-media URL, or `null` for any other URL. */
export function taskMediaPathFromUrl(url: string): null | string {
    const match = TASK_MEDIA_URL.exec(url);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}
