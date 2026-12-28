/** The values the tool inputs accept for a Task's type and Priority. */
import { Constants } from "../../../src/shared/api/database.types.ts";

export const TASK_TYPES = Constants.public.Enums.task_type;

/** By hand, as `TASK_PRIORITIES` in the app: `tasks.priority` is text with a CHECK, not an enum. */
export const PRIORITIES = ["high", "low", "medium", "urgent"] as const;
