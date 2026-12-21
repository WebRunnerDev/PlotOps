import { describe, expect, it } from "vitest";

import type { SprintBurndownDisplayPoint } from "@/features/sprints/model/build-sprint-burndown-display";

import { burndownTableRows } from "./burndown-table-rows";

function point(date: Date, remaining: number): SprintBurndownDisplayPoint {
    return {
        completedCumulative: 20 - remaining,
        date,
        ideal: 20,
        idealCompleted: 0,
        remaining,
        scope: 20,
    };
}

describe("burndownTableRows", () => {
    it("gives one row per day of a multi-day series", () => {
        const rows = burndownTableRows([
            point(new Date(2026, 7, 2), 20),
            point(new Date(2026, 7, 3), 15),
        ]);

        expect(rows.map((row) => [row.remaining, row.dayStart])).toEqual([
            [20, false],
            [15, false],
        ]);
    });

    it("keeps the cliff's start and end rows on one day, start marked", () => {
        const rows = burndownTableRows([
            point(new Date(2026, 7, 2, 0, 0), 20),
            point(new Date(2026, 7, 2, 23, 59), 12),
        ]);

        expect(rows.map((row) => [row.remaining, row.dayStart])).toEqual([
            [20, true],
            [12, false],
        ]);
    });

    it("merges a one-day series drawn as two equal points into one row", () => {
        const rows = burndownTableRows([
            point(new Date(2026, 7, 2, 0, 0), 12),
            point(new Date(2026, 7, 2, 23, 59), 12),
        ]);

        expect(rows.map((row) => [row.remaining, row.dayStart])).toEqual([
            [12, false],
        ]);
    });
});
