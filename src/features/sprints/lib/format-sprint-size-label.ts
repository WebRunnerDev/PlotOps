import type { Task } from "@/entities/task";

import { summarizeTaskEstimates } from "@/features/sprints/model/summarize-task-estimates";

/** "5 Tasks · 13 points", with what is still unestimated unless shown apart. */
export function formatSprintSizeLabel(
    t: (key: string, options?: Record<string, unknown>) => string,
    tasks: Task[],
    options: { omitUnestimated?: boolean } = {}
) {
    const summary = summarizeTaskEstimates(tasks);
    if (summary.estimatedCount === 0) {
        return t("sprints.taskCount", { count: summary.taskCount });
    }
    const pointsText = t("sprints.reportPointsValue", {
        count: summary.pointsSum,
    });
    if (summary.unestimatedCount === 0 || options.omitUnestimated) {
        return t("sprints.sizeWithPoints", {
            count: summary.taskCount,
            pointsText,
        });
    }
    return t("sprints.sizeWithPointsPartial", {
        count: summary.taskCount,
        pointsText,
        unestimated: summary.unestimatedCount,
    });
}
