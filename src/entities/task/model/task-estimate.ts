/** Fibonacci story-point scale (null / absent = unestimated). */
export const TASK_ESTIMATE_VALUES = [1, 2, 3, 5, 8, 13, 21] as const;

export type TaskEstimate = (typeof TASK_ESTIMATE_VALUES)[number];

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
