import type { CSSProperties } from "react";

/**
 * One step of the entrance, read by the `boot-rise` / `boot-fade` keyframes in
 * index.css: start offset (`y`), start opacity, delay and duration.
 */
export function bootEnterStyle({
    delayMs,
    durationMs,
    fromOpacity = 0,
    fromY = "0",
}: {
    delayMs: number;
    durationMs: number;
    fromOpacity?: number;
    fromY?: string;
}): CSSProperties {
    return {
        "--boot-delay": `${delayMs}ms`,
        "--boot-duration": `${durationMs}ms`,
        "--boot-from-opacity": fromOpacity,
        "--boot-from-y": fromY,
    } as CSSProperties;
}
