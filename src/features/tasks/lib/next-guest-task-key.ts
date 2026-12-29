import type { TaskType } from "@/entities/task";
import type { GuestSandbox } from "@/features/guest-mode";

const TASK_KEY_PREFIX: Record<TaskType, string> = {
    bug: "BUG",
    epic: "EPIC",
    story: "STORY",
    task: "TASK",
};

/**
 * Mirrors `set_task_key`: one sequence per Project for every type, and the
 * number of a deleted Task is never given again.
 */
export function nextGuestTaskKey(
    sandbox: GuestSandbox,
    projectId: string,
    taskType: TaskType
): string {
    const next = (sandbox.lastTaskNumbers?.[projectId] ?? 0) + 1;
    sandbox.lastTaskNumbers = { ...sandbox.lastTaskNumbers, [projectId]: next };
    return `${TASK_KEY_PREFIX[taskType]}-${next}`;
}
