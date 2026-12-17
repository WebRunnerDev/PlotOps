import { describe, expect, it } from "vitest";

import type { Task, TaskEstimate } from "@/entities/task";

import { formatSprintSizeLabel } from "@/features/sprints/lib/format-sprint-size-label";

const t = (key: string, options?: Record<string, unknown>) =>
    `${key} ${JSON.stringify(options)}`;

/** `null`: a Task without an estimate. */
function tasks(...estimates: Array<null | TaskEstimate>) {
    return estimates.map(
        (estimate, index) =>
            ({ estimate: estimate ?? undefined, id: String(index) }) as Task
    );
}

const points = t("sprints.reportPointsValue", { count: 8 });

describe("formatSprintSizeLabel", () => {
    it("counts Tasks only when none is estimated", () => {
        expect(formatSprintSizeLabel(t, tasks(null, null))).toBe(
            t("sprints.taskCount", { count: 2 })
        );
    });

    it("adds points when every Task is estimated", () => {
        expect(formatSprintSizeLabel(t, tasks(3, 5))).toBe(
            t("sprints.sizeWithPoints", { count: 2, pointsText: points })
        );
    });

    it("says how many are unestimated", () => {
        expect(formatSprintSizeLabel(t, tasks(3, 5, null))).toBe(
            t("sprints.sizeWithPointsPartial", {
                count: 3,
                pointsText: points,
                unestimated: 1,
            })
        );
    });

    it("leaves the unestimated out when the chip shows them", () => {
        expect(
            formatSprintSizeLabel(t, tasks(3, 5, null), {
                omitUnestimated: true,
            })
        ).toBe(t("sprints.sizeWithPoints", { count: 3, pointsText: points }));
    });
});
