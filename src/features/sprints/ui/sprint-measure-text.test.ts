import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { formatMeasure, scopeUnit } from "./sprint-measure-text";

const ru = localeTranslator("ru", "board");

/** "{{done}} из {{scope}} {{unit}}", the way the Sprints page fills it. */
function workDone(
    done: number,
    scope: number,
    metric: "count" | "points"
): string {
    return ru("sprintsPage.workDoneValue", {
        done,
        scope,
        unit: scopeUnit(ru, metric, scope),
    });
}

describe("scopeUnit in RU", () => {
    it("agrees with the scope, not with what is done", () => {
        expect(workDone(1, 5, "count")).toBe("1 из 5 задач");
    });

    it("reads in the genitive after «из 1»", () => {
        expect(workDone(0, 1, "count")).toBe("0 из 1 задачи");
    });

    it("says «балла» after «из 21» points", () => {
        expect(workDone(3, 21, "points")).toBe("3 из 21 балла");
    });
});

describe("formatMeasure in RU", () => {
    const measure = { count: 5, points: 21, unestimated: 0 };

    it("counts Tasks when the metric is count", () => {
        expect(formatMeasure(ru, measure, "count")).toBe("5 задач");
    });

    it("counts points when the metric is points", () => {
        expect(formatMeasure(ru, measure, "points")).toBe("21 балл");
    });
});
