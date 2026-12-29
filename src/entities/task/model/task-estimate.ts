import { TASK_ESTIMATE_VALUES, type TaskEstimate } from "@domain/task-values";

/** Fibonacci story-point scale (null / absent = unestimated). */
export { TASK_ESTIMATE_VALUES, type TaskEstimate } from "@domain/task-values";

export function isTaskEstimate(value: unknown): value is TaskEstimate {
    return (
        typeof value === "number" &&
        (TASK_ESTIMATE_VALUES as readonly number[]).includes(value)
    );
}

/** Parse a patch/API value; throws when outside Fibonacci | null. */
export function parseTaskEstimate(value?: unknown): null | TaskEstimate {
    if (value === null || isTaskEstimate(value)) return value;
    throw new TypeError("Estimate must be a Fibonacci story point");
}
