import { describe, expect, it } from "vitest";

import { fromMergeTargetValue, toMergeTargetValue } from "./merge-target-value";

describe("merge target Select value", () => {
    it.each([
        ["last_column", null, "last_column"],
        ["none", null, "none"],
        ["column", "col-1", "column:col-1"],
    ] as const)(
        "mode %s with column %s is %s, and reads back the same",
        (mode, columnId, value) => {
            expect(toMergeTargetValue(mode, columnId)).toBe(value);
            expect(fromMergeTargetValue(value)).toEqual({
                merge_target_column_id: columnId,
                merge_target_mode: mode,
            });
        }
    );

    it("shows a column mode without a column as none", () => {
        expect(toMergeTargetValue("column", null)).toBe("none");
    });
});
