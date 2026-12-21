import type { SprintBurndownDisplayPoint } from "@/features/sprints/model/build-sprint-burndown-display";

export type BurndownTableRow = SprintBurndownDisplayPoint & {
    /** An earlier point of the same day: the chart's synthesized start. */
    dayStart: boolean;
};

/**
 * The burndown chart's points as table rows, so the table reads what the
 * chart draws. Two points on one day (the open→close cliff) become a start
 * row and an end row; an identical second point (a one-day series drawn as
 * a flat segment) is one row.
 */
export function burndownTableRows(
    points: readonly SprintBurndownDisplayPoint[]
): BurndownTableRow[] {
    const rows: BurndownTableRow[] = [];
    for (const point of points) {
        const previous = rows.at(-1);
        if (previous && sameDay(previous.date, point.date)) {
            if (sameValues(previous, point)) continue;
            previous.dayStart = true;
        }
        rows.push({ ...point, dayStart: false });
    }
    return rows;
}

function sameDay(a: Date, b: Date): boolean {
    return a.toDateString() === b.toDateString();
}

function sameValues(
    a: SprintBurndownDisplayPoint,
    b: SprintBurndownDisplayPoint
): boolean {
    return (
        a.completedCumulative === b.completedCumulative &&
        a.ideal === b.ideal &&
        a.idealCompleted === b.idealCompleted &&
        a.remaining === b.remaining &&
        a.scope === b.scope
    );
}
