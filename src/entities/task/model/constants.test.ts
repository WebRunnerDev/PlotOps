import { describe, expect, it } from "vitest";

import { Constants } from "@/shared/api/database.types";

import {
    isTaskPriority,
    isTaskType,
    isWorkItemTaskType,
    TASK_TYPES,
    WORK_ITEM_TASK_TYPES,
} from "./constants";

describe("Task types", () => {
    it("lists every type of the DB enum, Epic first", () => {
        expect(TASK_TYPES).toEqual(["epic", "story", "task", "bug"]);
        expect(TASK_TYPES).toHaveLength(
            Constants.public.Enums.task_type.length
        );
    });

    it("leaves Epic out of the level-0 types", () => {
        expect(WORK_ITEM_TASK_TYPES).toEqual(["story", "task", "bug"]);
    });
});

describe("guards for stored values", () => {
    it.each(["epic", "story", "task", "bug"])(
        "isTaskType accepts %s",
        (type) => {
            expect(isTaskType(type)).toBe(true);
        }
    );

    it.each(["feature", "", null, undefined])(
        "isTaskType refuses %s",
        (value) => {
            expect(isTaskType(value)).toBe(false);
        }
    );

    it("isWorkItemTaskType accepts a story", () => {
        expect(isWorkItemTaskType("story")).toBe(true);
    });

    it("isWorkItemTaskType refuses an epic", () => {
        expect(isWorkItemTaskType("epic")).toBe(false);
    });

    it.each(["urgent", "high", "medium", "low"])(
        "isTaskPriority accepts %s",
        (priority) => {
            expect(isTaskPriority(priority)).toBe(true);
        }
    );

    it.each(["none", "", null, undefined])(
        "isTaskPriority refuses %s",
        (value) => {
            expect(isTaskPriority(value)).toBe(false);
        }
    );
});
