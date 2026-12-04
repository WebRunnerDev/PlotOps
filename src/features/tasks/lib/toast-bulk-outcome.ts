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

/**
 * Report a bulk action in one toast: success when every Task went through,
 * an error when none did, a warning with the counts when some failed. When
 * the server refused a Parent Task (its Subtask may be one the client never
 * loaded), the toast says so in its description.
 */
export function toastBulkOutcome(
    translate: (key: string, options?: Record<string, unknown>) => string,
    { done, errors, failed }: BulkOutcome,
    keys: BulkOutcomeToastKeys
): void {
    if (failed.length === 0) {
        toast.success(translate(keys.done, { count: done.length }));
        return;
    }
    const refusal = [...errors.values()]
        .map((error) => parentGateRefusalFromError(error))
        .find((reason) => reason !== null);
    const details = refusal
        ? { description: translate(PARENT_GATE_TOAST_KEY[refusal]) }
        : undefined;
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
