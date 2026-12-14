import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";
import { taskCardAccessibleName } from "@/features/tasks/lib/task-card-accessible-name";

const en = localeTranslator("en", "board");
const ru = localeTranslator("ru", "board");

const task = {
    assignee: { id: "user-1", name: "Anna Petrova" },
    key: "WEB-12",
    priority: "high" as const,
    title: "Fix login redirect",
};

describe("taskCardAccessibleName", () => {
    it("names the key, title, Priority and Assignee of a board card", () => {
        expect(taskCardAccessibleName(task, en)).toBe(
            "WEB-12: Fix login redirect, Priority: High, Assignee: Anna Petrova"
        );
    });

    it("says the same in Russian", () => {
        expect(taskCardAccessibleName(task, ru)).toBe(
            "WEB-12: Fix login redirect, Приоритет: Высокий, Исполнитель: Anna Petrova"
        );
    });

    it("leaves Priority out when the card shows none", () => {
        expect(
            taskCardAccessibleName({ ...task, priority: undefined }, en)
        ).toBe("WEB-12: Fix login redirect, Assignee: Anna Petrova");
    });

    it.each([
        {
            language: "English",
            name: "WEB-12: Fix login redirect, Priority: High, Unassigned",
            t: en,
        },
        {
            language: "Russian",
            name: "WEB-12: Fix login redirect, Приоритет: Высокий, Не назначен",
            t: ru,
        },
    ])(
        "says Unassigned in $language when the card has no Assignee",
        ({ name, t }) => {
            expect(
                taskCardAccessibleName({ ...task, assignee: undefined }, t)
            ).toBe(name);
        }
    );
});
