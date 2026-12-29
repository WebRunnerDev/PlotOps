import { TASK_ESTIMATE_VALUES, TASK_PRIORITIES } from "@domain/task-values.ts";
import { z } from "zod";

import { Constants } from "../../../src/shared/api/database.types.ts";
import { MAX_LIST_LIMIT, MAX_LIST_OFFSET } from "./limits.ts";

/** Alphabetical, as the tools' schemas and errors list them. */
export const PRIORITIES = TASK_PRIORITIES.toSorted();

export const ESTIMATE_INPUT = z
    .literal(TASK_ESTIMATE_VALUES)
    .nullable()
    .describe("Fibonacci story points (Manager+); null clears")
    .optional();

export const LIMIT_INPUT = z.int().min(1).max(MAX_LIST_LIMIT).optional();

export const OFFSET_INPUT = z.int().min(0).max(MAX_LIST_OFFSET).optional();

export const PRIORITY_INPUT = z.enum(PRIORITIES).nullable().optional();

export const TASK_TYPE_INPUT = z
    .enum(Constants.public.Enums.task_type)
    .optional();
