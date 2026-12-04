import { toast } from "sonner";

import type { BulkOutcome } from "@/features/tasks/lib/run-each-settled";

import {
    PARENT_GATE_TOAST_KEY,
    parentGateRefusalFromError,
} from "@/features/tasks/lib/task-structure";

/** The texts of one bulk action, as keys in the `board` namespace. */
export type BulkOutcomeToastKeys = {
    /** Every Task went through; gets `count`. */
    done: string;
    /** Several Tasks, every one failed; gets `count`. */
    failedCount: string;
    /** The only Task failed. */
    failedOne: string;
    /** Some went through; gets `count` (failed), `done`, `failed`, `total`. */
    partly: string;
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** How many refused Parent Tasks the toast names before "and N more". */
const NAMED_REFUSED_TASKS = 3;

/**
 * Report a bulk action in one toast: success when every Task went through,
 * an error when none did, a warning with the counts when some failed. When
 * a Parent Task was refused (by the client gate, or by the server: its
 * Subtask may be one the client never loaded), the toast says why in its
 * description and names the refused Parent Tasks by key (`taskKey` looks
 * them up; ids it does not know go unnamed).
 */
export function toastBulkOutcome(
    translate: Translate,
    { done, errors, failed }: BulkOutcome,
    keys: BulkOutcomeToastKeys,
    options?: { taskKey?: (id: string) => string | undefined }
): void {
    if (failed.length === 0) {
        toast.success(translate(keys.done, { count: done.length }));
        return;
    }
    const description = refusalDescription(translate, errors, options?.taskKey);
    const details = description ? { description } : undefined;
    if (done.length === 0) {
        toast.error(
            failed.length === 1
                ? translate(keys.failedOne)
                : translate(keys.failedCount, { count: failed.length }),
            details
        );
        return;
    }
    toast.warning(
        translate(keys.partly, {
            count: failed.length,
            done: done.length,
            failed: failed.length,
            total: done.length + failed.length,
        }),
        details
    );
}

/** Why Parent Tasks were refused, naming them; undefined if none was. */
function refusalDescription(
    translate: Translate,
    errors: BulkOutcome["errors"],
    taskKey: ((id: string) => string | undefined) | undefined
): string | undefined {
    const refusals = [...errors].flatMap(([id, error]) => {
        const reason = parentGateRefusalFromError(error);
        return reason ? [{ id, reason }] : [];
    });
    const first = refusals[0];
    if (!first) return undefined;
    const reason = translate(PARENT_GATE_TOAST_KEY[first.reason]);
    const taskKeys = refusals
        .filter((refusal) => refusal.reason === first.reason)
        .map((refusal) => taskKey?.(refusal.id))
        .filter((key) => key !== undefined);
    if (taskKeys.length === 0) return reason;
    const named = taskKeys.slice(0, NAMED_REFUSED_TASKS).join(", ");
    const more = taskKeys.length - NAMED_REFUSED_TASKS;
    return more > 0
        ? translate("subtasks.refusedTasksAndMore", {
              keys: named,
              more,
              reason,
          })
        : translate("subtasks.refusedTasks", { keys: named, reason });
}
