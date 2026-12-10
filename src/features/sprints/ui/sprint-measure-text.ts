import type {
    SprintReportMeasure,
    SprintReportMetric,
} from "@/features/sprints/model/build-sprint-report-summary";

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** A Sprint measure as a number and its word: «8 баллов», «3 задачи». */
export function formatMeasure(
    t: Translate,
    measure: SprintReportMeasure,
    metric: SprintReportMetric
): string {
    return metric === "points"
        ? t("sprints.reportPointsValue", { count: measure.points })
        : t("sprints.reportTasksValue", { count: measure.count });
}

/**
 * The unit of a Sprint's scope for «{{done}} из {{scope}} {{unit}}».
 *
 * The unit agrees with `scope`, never with `done`, and RU puts it in the
 * genitive (`unitPoints_one` is «балла», `unitTasks_one` «задачи»), so it
 * only reads right after «из {{scope}}»: «из 1 задачи», «из 5 задач».
 */
export function scopeUnit(
    t: Translate,
    metric: SprintReportMetric,
    scope: number
): string {
    return t(metric === "points" ? "sprints.unitPoints" : "sprints.unitTasks", {
        count: scope,
    });
}
