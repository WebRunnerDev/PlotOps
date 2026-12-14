import { describe, expect, it } from "vitest";

import {
    TASK_CARD_OPEN_ATTRIBUTE,
    TASK_CARD_OPEN_FOCUS_RING_CLASS,
} from "@/features/tasks/ui/task-card-open-focus";

describe("Task card open button focus ring", () => {
    it.each(TASK_CARD_OPEN_FOCUS_RING_CLASS.split(" "))(
        "%s draws only while the open button has keyboard focus",
        (className) => {
            expect(className).toMatch(
                new RegExp(
                    String.raw`^has-\[\[${TASK_CARD_OPEN_ATTRIBUTE}\]:focus-visible\]:\S+$`
                )
            );
        }
    );
});
