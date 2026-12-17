import type { TFunction } from "i18next";

import { describe, expect, it } from "vitest";

import type { ListBulkAction } from "@/widgets/list-page/lib/list-bulk-action";

import { localeTranslator } from "@/app/locales/test-translator";
import {
    listBulkAsksFirst,
    listBulkConfirmCopy,
} from "@/widgets/list-page/lib/list-bulk-confirm";

const PRIORITY: ListBulkAction = { kind: "priority", priority: "high" };

describe("listBulkAsksFirst", () => {
    it.each<[string, ListBulkAction, number, boolean]>([
        ["runs a field edit on 9 Tasks at once", PRIORITY, 9, false],
        ["asks before a field edit on 10 Tasks", PRIORITY, 10, true],
        ["asks before an archive of 1 Task", { kind: "archive" }, 1, true],
    ])("%s", (_title, action, count, expected) => {
        expect(listBulkAsksFirst(action, count)).toBe(expected);
    });
});

describe("listBulkConfirmCopy", () => {
    const en = localeTranslator("en", "board") as unknown as TFunction<"board">;
    const ru = localeTranslator("ru", "board") as unknown as TFunction<"board">;

    it.each<[string, TFunction<"board">, ListBulkAction, string, string]>([
        [
            "names the field, the value and the count of an edit",
            en,
            PRIORITY,
            "Priority",
            "Set Priority to “High” on 12 Tasks?",
        ],
        [
            "names the field, the value and the count of an edit in Russian",
            ru,
            PRIORITY,
            "Приоритет",
            "Поставить «High» в поле «Приоритет» у 12 задач?",
        ],
        [
            "names the Label an edit adds",
            en,
            { kind: "addLabel", labelId: "l-1" },
            "Add Label",
            "Add Label “High” to 12 Tasks?",
        ],
        [
            "names the Label an edit takes off",
            en,
            { kind: "removeLabel", labelId: "l-1" },
            "Remove Label",
            "Remove Label “High” from 12 Tasks?",
        ],
    ])("%s", (_title, t, action, field, expected) => {
        expect(
            listBulkConfirmCopy({ action, field, value: "High" }, 12, t).title
        ).toBe(expected);
    });

    it.each<[string, ListBulkAction, boolean]>([
        [
            "says a new Assignee becomes each Task's Watcher",
            { assigneeId: "u-1", kind: "assignee" },
            true,
        ],
        [
            "does not say a Watcher is added when the Tasks are unassigned",
            { assigneeId: null, kind: "assignee" },
            false,
        ],
        ["does not say a Watcher is added for a Priority", PRIORITY, false],
    ])("%s", (_title, action, mentionsWatcher) => {
        const { description } = listBulkConfirmCopy(
            { action, field: "Assignee", value: "Olga" },
            12,
            en
        );
        expect(description.includes("Watcher")).toBe(mentionsWatcher);
    });

    it("asks before an archive with the archive's own copy", () => {
        expect(
            listBulkConfirmCopy(
                { action: { kind: "archive" }, field: "", value: "" },
                12,
                en
            )
        ).toMatchObject({
            confirmVariant: "destructive",
            title: "Archive 12 Tasks?",
        });
    });
});
