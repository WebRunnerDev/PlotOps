import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
    SprintBurndownDay,
    SprintBurndownSeries,
} from "@/features/sprints/model/build-sprint-burndown-series";

import { ChartYValueAxis } from "@/components/charts/chart-y-value-axis";
import { Grid } from "@/components/charts/grid";
import { Line } from "@/components/charts/line";
import { LineChart } from "@/components/charts/line-chart";
import { ChartTooltip } from "@/components/charts/tooltip";
import { XAxis } from "@/components/charts/x-axis";
import {
    FlowDataTable,
    flowTableHeadClassName,
    formatShortDate,
} from "@/features/flow-reports/ui";
import {
    buildSprintBurndownDisplayPoints,
    parseIsoDateLocal,
} from "@/features/sprints/model/build-sprint-burndown-display";
import { appLocale } from "@/shared/lib/app-locale";
import { Button } from "@/shared/shadcn/ui/button";
import { ButtonGroup } from "@/shared/shadcn/ui/button-group";

type ChartMode = "burndown" | "burnup";

type TableColumn = {
    key:
        | "completedCumulative"
        | "ideal"
        | "idealCompleted"
        | "remaining"
        | "scope";
    labelKey: string;
};

/** The lines each view draws, in legend order: the table shows the same. */
const TABLE_COLUMNS: Record<ChartMode, TableColumn[]> = {
    burndown: [
        { key: "ideal", labelKey: "sprints.burndownIdeal" },
        { key: "remaining", labelKey: "sprints.burndownActual" },
    ],
    burnup: [
        { key: "idealCompleted", labelKey: "sprints.burnupIdeal" },
        { key: "scope", labelKey: "sprints.burnupScope" },
        { key: "completedCumulative", labelKey: "sprints.burnupCompleted" },
    ],
};

export function SprintBurndownChart({
    mode,
    series,
}: {
    mode: "active" | "closed";
    series: SprintBurndownSeries;
}) {
    const { t } = useTranslation("board");
    const [chartMode, setChartMode] = useState<ChartMode>("burndown");

    const chartData = useMemo(
        () => buildSprintBurndownDisplayPoints(series, mode),
        [mode, series]
    );

    const pace = useMemo(() => {
        const last = chartData.at(-1);
        if (!last) return null;
        if (chartMode === "burndown") {
            return {
                actual: last.remaining,
                ideal: last.ideal,
                kind: "remaining" as const,
            };
        }
        return {
            actual: last.completedCumulative,
            ideal: last.idealCompleted,
            kind: "completed" as const,
        };
    }, [chartData, chartMode]);

    if (series.emptyReason) {
        return (
            <p className="text-ui text-muted-foreground">
                {t(`sprints.burndownEmpty.${series.emptyReason}`)}
            </p>
        );
    }

    if (series.days.length === 0 || chartData.length === 0) {
        return (
            <p className="text-ui text-muted-foreground">
                {t("sprints.burndownEmpty.missing_dates")}
            </p>
        );
    }

    const metricLabel =
        series.metric === "points"
            ? t(
                  chartMode === "burndown"
                      ? "sprints.burndownMetricPoints"
                      : "sprints.burnupMetricPoints"
              )
            : t(
                  chartMode === "burndown"
                      ? "sprints.burndownMetricCount"
                      : "sprints.burnupMetricCount"
              );

    return (
        <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                    <h3 className="text-ui font-medium">
                        {t(
                            chartMode === "burndown"
                                ? "sprints.burndownTitle"
                                : "sprints.burnupTitle"
                        )}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        {metricLabel}
                    </p>
                </div>
                <ButtonGroup aria-label={t("sprints.chartModeLabel")}>
                    <Button
                        onClick={() => setChartMode("burndown")}
                        size="xs"
                        type="button"
                        variant={
                            chartMode === "burndown" ? "default" : "outline"
                        }
                    >
                        {t("sprints.burndownTitle")}
                    </Button>
                    <Button
                        onClick={() => setChartMode("burnup")}
                        size="xs"
                        type="button"
                        variant={chartMode === "burnup" ? "default" : "outline"}
                    >
                        {t("sprints.burnupTitle")}
                    </Button>
                </ButtonGroup>
            </div>

            {pace ? (
                <p className="text-sm text-muted-foreground">
                    {chartMode === "burndown"
                        ? t("sprints.burndownPaceRemaining", {
                              actual: pace.actual,
                              ideal: pace.ideal,
                          })
                        : t("sprints.burndownPaceCompleted", {
                              actual: pace.actual,
                              ideal: pace.ideal,
                          })}
                </p>
            ) : null}

            {series.metric === "points" && series.unestimatedCount > 0 ? (
                <p className="text-sm text-muted-foreground">
                    {t("sprints.burndownUnestimated", {
                        count: series.unestimatedCount,
                    })}
                </p>
            ) : null}
            {series.metric === "count" ? (
                <p className="text-sm text-muted-foreground">
                    {t("sprints.burndownCountFallback")}
                </p>
            ) : null}

            <div className="min-w-0 w-full max-w-2xl">
                <LineChart
                    aspectRatio="16 / 9"
                    className="min-h-[180px] w-full"
                    data={chartData}
                    margin={{ bottom: 34, left: 40, right: 12, top: 12 }}
                    status="ready"
                    yDomainTween={false}
                >
                    <Grid horizontal numTicksRows={4} />
                    {chartMode === "burndown" ? (
                        <>
                            <Line
                                dataKey="ideal"
                                fadeEdges={false}
                                showHighlight={false}
                                stroke="var(--chart-line-secondary)"
                                strokeWidth={1.5}
                            />
                            <Line
                                dataKey="remaining"
                                fadeEdges={false}
                                stroke="var(--chart-line-primary)"
                                strokeWidth={2.5}
                            />
                        </>
                    ) : (
                        <>
                            <Line
                                dataKey="idealCompleted"
                                fadeEdges={false}
                                showHighlight={false}
                                stroke="var(--chart-line-secondary)"
                                strokeWidth={1.5}
                            />
                            <Line
                                dataKey="scope"
                                fadeEdges={false}
                                stroke="var(--chart-3)"
                                strokeWidth={1.5}
                            />
                            <Line
                                dataKey="completedCumulative"
                                fadeEdges={false}
                                stroke="var(--chart-line-primary)"
                                strokeWidth={2.5}
                            />
                        </>
                    )}
                    <ChartYValueAxis numTicks={4} />
                    <XAxis numTicks={Math.min(5, chartData.length)} />
                    <ChartTooltip
                        backgroundColor="var(--popover)"
                        rows={(point) =>
                            chartMode === "burndown"
                                ? [
                                      {
                                          color: "var(--chart-line-secondary)",
                                          label: t("sprints.burndownIdeal"),
                                          value: Number(point.ideal ?? 0),
                                      },
                                      {
                                          color: "var(--chart-line-primary)",
                                          label: t("sprints.burndownActual"),
                                          value: Number(point.remaining ?? 0),
                                      },
                                  ]
                                : [
                                      {
                                          color: "var(--chart-line-secondary)",
                                          label: t("sprints.burnupIdeal"),
                                          value: Number(
                                              point.idealCompleted ?? 0
                                          ),
                                      },
                                      {
                                          color: "var(--chart-3)",
                                          label: t("sprints.burnupScope"),
                                          value: Number(point.scope ?? 0),
                                      },
                                      {
                                          color: "var(--chart-line-primary)",
                                          label: t("sprints.burnupCompleted"),
                                          value: Number(
                                              point.completedCumulative ?? 0
                                          ),
                                      },
                                  ]
                        }
                        showDatePill={false}
                        showDots
                    />
                </LineChart>
            </div>

            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                {chartMode === "burndown" ? (
                    <>
                        <LegendSwatch
                            label={t("sprints.burndownIdeal")}
                            tone="secondary"
                        />
                        <LegendSwatch
                            label={t("sprints.burndownActual")}
                            tone="primary"
                        />
                    </>
                ) : (
                    <>
                        <LegendSwatch
                            label={t("sprints.burnupIdeal")}
                            tone="secondary"
                        />
                        <LegendSwatch
                            label={t("sprints.burnupScope")}
                            tone="muted"
                        />
                        <LegendSwatch
                            label={t("sprints.burnupCompleted")}
                            tone="primary"
                        />
                    </>
                )}
            </div>

            <p className="text-sm text-muted-foreground">
                {t(
                    mode === "active"
                        ? "sprints.burndownProxyHintActive"
                        : "sprints.burndownProxyHintClosed"
                )}
            </p>

            <BurndownDataTable
                chartMode={chartMode}
                // The chart's last point bounds the rows: a closed Sprint
                // drops the empty days after its close.
                days={series.days.filter(
                    (day) =>
                        day.remaining !== null &&
                        parseIsoDateLocal(day.date) <= chartData.at(-1)!.date
                )}
            />
        </div>
    );
}

/** "Show as table" under the chart: its numbers for screen readers. */
function BurndownDataTable({
    chartMode,
    days,
}: {
    chartMode: ChartMode;
    days: SprintBurndownDay[];
}) {
    const { t } = useTranslation("board");
    const locale = appLocale();
    const number = new Intl.NumberFormat(locale);
    const columns = TABLE_COLUMNS[chartMode];

    return (
        <FlowDataTable>
            <thead className={flowTableHeadClassName}>
                <tr>
                    <th className="px-3 py-1.5 font-normal" scope="col">
                        {t("flow.columnDate")}
                    </th>
                    {columns.map((column) => (
                        <th
                            className="px-3 py-1.5 text-right font-normal"
                            key={column.key}
                            scope="col"
                        >
                            {t(column.labelKey)}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {days.map((day) => (
                    <tr
                        className="transition-colors hover:bg-primary/5"
                        key={day.date}
                    >
                        <th
                            className="px-3 py-1.5 font-normal whitespace-nowrap"
                            scope="row"
                        >
                            {formatShortDate(
                                parseIsoDateLocal(day.date),
                                locale
                            )}
                        </th>
                        {columns.map((column) => (
                            <td
                                className="px-3 py-1.5 text-right"
                                key={column.key}
                            >
                                {number.format(day[column.key] ?? 0)}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </FlowDataTable>
    );
}

function LegendSwatch({
    label,
    tone,
}: {
    label: string;
    tone: "muted" | "primary" | "secondary";
}) {
    const className =
        tone === "primary"
            ? "bg-primary"
            : tone === "secondary"
              ? "bg-muted-foreground"
              : "bg-chart-3";
    return (
        <span className="inline-flex items-center gap-1.5">
            <span
                aria-hidden
                className={`inline-block h-0.5 w-4 ${className}`}
            />
            {label}
        </span>
    );
}
