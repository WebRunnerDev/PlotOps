import {
    columnSizingFeature,
    rowSelectionFeature,
    tableFeatures,
} from "@tanstack/react-table";

/**
 * What the Backlog table uses of TanStack Table: a method of any other
 * feature (sorting, hidden columns, …) doesn't exist until it is added here.
 */
export const backlogTableFeatures = tableFeatures({
    columnSizingFeature,
    rowSelectionFeature,
});

export type BacklogTableFeatures = typeof backlogTableFeatures;
