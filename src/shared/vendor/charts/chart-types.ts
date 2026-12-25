/**
 * Plain chart types shared by the context and the helpers it imports. Kept out
 * of `chart-context.tsx` so those helpers do not import it back (TASK-251).
 */
export interface LineConfig {
    dataKey: string;
    stroke: string;
    strokeWidth: number;
    /** Scale group id (Recharts `yAxisId`). Default: `"left"`. */
    yAxisId?: number | string;
}

export interface Margin {
    bottom: number;
    left: number;
    right: number;
    top: number;
}

export interface TooltipData {
    /** Index in the data array */
    index: number;
    /** The data point being hovered */
    point: Record<string, unknown>;
    /** X position in pixels (relative to chart area) */
    x: number;
    /** X positions for each series (for grouped bars), keyed by dataKey */
    xPositions?: Record<string, number>;
    /** Y positions for each line, keyed by dataKey */
    yPositions: Record<string, number>;
}
