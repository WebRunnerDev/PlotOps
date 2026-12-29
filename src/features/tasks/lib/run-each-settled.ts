import {
    orderTaskIdsChildrenFirst,
    type ParentGateTask,
} from "@/features/tasks/lib/task-structure";

/** Which ids a bulk action went through for, and which it failed for. */
export type BulkOutcome = {
    done: string[];
    /** Why each failed id failed: the error its step threw. */
    errors: ReadonlyMap<string, unknown>;
    failed: string[];
};

/** A bulk outcome where some failed ids were never tried. */
export type BulkOutcomeWithSkipped = BulkOutcome & {
    /**
     * Failed without being tried: a Parent Task whose Subtask failed, or an
     * id the client gate refused.
     */
    skipped: string[];
};

/**
 * Run `step` for each id, one at a time and in order, and keep going after a
 * failure: a bulk action reports what it did instead of stopping at the first
 * refused id.
 */
export async function runEachSettled(
    ids: readonly string[],
    step: (id: string) => Promise<unknown>
): Promise<BulkOutcome> {
    const done: string[] = [];
    const failed: string[] = [];
    const errors = new Map<string, unknown>();
    for (const id of ids) {
        try {
            await step(id);
            done.push(id);
        } catch (error) {
            failed.push(id);
            errors.set(id, error);
        }
    }
    return { done, errors, failed };
}

/**
 * `runEachSettled` for Parent Tasks and their Subtasks (bulk delete): each
 * Subtask runs before its Parent Task. A Parent Task whose Subtask failed is
 * not tried, since the server refuses to delete a Parent Task while Subtasks
 * exist: it counts as failed and is listed in `skipped`. So does an id
 * `refuse` (the client gate) returns an error for, with that error (checked
 * first, so the gate's reason wins over "a Subtask failed"); the rest go on.
 */
export async function runEachSettledChildrenFirst(
    ids: readonly string[],
    tasks: readonly Pick<ParentGateTask, "id" | "parentId">[],
    step: (id: string) => Promise<unknown>,
    options?: { refuse?: (id: string) => Error | undefined }
): Promise<BulkOutcomeWithSkipped> {
    const parentIdById = new Map(tasks.map((task) => [task.id, task.parentId]));
    const failed = new Set<string>();
    const skipped: string[] = [];
    const outcome = await runEachSettled(
        orderTaskIdsChildrenFirst(ids, tasks),
        async (id) => {
            const refusal = options?.refuse?.(id);
            if (refusal !== undefined) {
                skipped.push(id);
                failed.add(id);
                throw refusal;
            }
            const subtaskFailed = [...failed].some(
                (failedId) => parentIdById.get(failedId) === id
            );
            if (subtaskFailed) {
                skipped.push(id);
                failed.add(id);
                throw new Error(
                    "Skipped: a Subtask of this Parent Task failed"
                );
            }
            try {
                return await step(id);
            } catch (error) {
                failed.add(id);
                throw error;
            }
        }
    );
    return { ...outcome, skipped };
}
