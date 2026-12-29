export const COMMENT_NOT_YOURS =
    "Comment not found or not yours: only your own comments can be edited or deleted";

/** RLS on `task_watchers` (ADR 0029), in Role terms. */
export const WATCH_REFUSED =
    "Only Contributor+ can manage another person's Watch, and only for a Team Owner or Member who can view the Task";

/**
 * Throws a write error; an RLS / privilege refusal (42501) is reworded in
 * Role terms, since Postgres names only the policy's table.
 */
export function refusedAs(
    error: { code?: string; message: string },
    roleMessage: string
): never {
    throw new Error(error.code === "42501" ? roleMessage : error.message);
}
