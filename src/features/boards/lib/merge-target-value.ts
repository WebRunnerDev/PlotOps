import type { BoardMergeTargetMode } from "@/entities/board";
import type { UpdateBoardPatch } from "@/features/boards/model/types";

const MERGE_TARGET_COLUMN_PREFIX = "column:";

/** The Board patch for a Select value of `toMergeTargetValue`. */
export function fromMergeTargetValue(
    value: string
): Pick<UpdateBoardPatch, "merge_target_column_id" | "merge_target_mode"> {
    if (value.startsWith(MERGE_TARGET_COLUMN_PREFIX)) {
        return {
            merge_target_column_id: value.slice(
                MERGE_TARGET_COLUMN_PREFIX.length
            ),
            merge_target_mode: "column",
        };
    }
    return {
        merge_target_column_id: null,
        merge_target_mode: value === "none" ? "none" : "last_column",
    };
}

/** Select value: `last_column` | `none` | `column:<id>`. */
export function toMergeTargetValue(
    mode: BoardMergeTargetMode,
    columnId: null | string
): string {
    if (mode !== "column") return mode;
    return columnId ? `${MERGE_TARGET_COLUMN_PREFIX}${columnId}` : "none";
}
