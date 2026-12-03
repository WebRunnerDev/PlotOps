/** Which ids a bulk action went through for, and which it failed for. */
export type BulkOutcome = { done: string[]; failed: string[] };

/**
 * Run `step` for each id, one at a time and in order, and keep going after a
 * failure: a bulk action reports what it did instead of stopping at the first
 * refused id.
 */
export async function runEachSettled(
    ids: readonly string[],
    step: (id: string) => Promise<unknown>
): Promise<BulkOutcome> {
    const outcome: BulkOutcome = { done: [], failed: [] };
    for (const id of ids) {
        try {
            await step(id);
            outcome.done.push(id);
        } catch {
            outcome.failed.push(id);
        }
    }
    return outcome;
}
