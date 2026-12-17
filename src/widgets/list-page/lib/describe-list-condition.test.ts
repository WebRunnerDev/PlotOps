import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import type { ListCondition } from "@/features/list";
import type { ListOptions } from "@/widgets/list-page/model/use-list-options";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

import { describeListCondition } from "./describe-list-condition";

const OPTIONS: ListOptions = {
    boardColumns: [],
    boardNames: new Map(),
    columnsByBoardId: new Map(),
    customFields: [],
    jqlNames: {
        boards: [],
        columns: [],
        customFields: [],
        epics: [],
        labels: [],
        parents: [],
        people: [],
        sprints: [],
    },
    live: undefined,
    liveLoad: "ready",
    load: "ready",
    retry: () => {},
    sprints: [],
    values: {
        assignee: [{ label: "Viktor Viewer", value: "u-viewer" }],
        priority: [
            { label: "High", value: "high" },
            { label: "Urgent", value: "urgent" },
        ],
    },
};

function describeInEnglish(
    condition: ListCondition,
    options: ListOptions = OPTIONS
): string {
    return describeListCondition(
        condition,
        options,
        i18next.getFixedT("en", "board")
    );
}

beforeAll(async () => {
    // The app's i18next instance (`src/app/i18n.ts`) needs a browser.
    await i18next.init({
        initAsync: false,
        lng: "en",
        resources: { en: { board: boardEn }, ru: { board: boardRu } },
    });
});

describe("describeListCondition", () => {
    it("names the values a condition picks by their labels", () => {
        expect(
            describeInEnglish({
                field: "priority",
                op: "isNot",
                values: ["high", "urgent"],
            })
        ).toBe("Priority is not: High, Urgent");
    });

    it("names a value no option has as Unknown once the options are loaded", () => {
        expect(
            describeInEnglish({
                field: "assignee",
                op: "is",
                values: ["u-gone"],
            })
        ).toBe("Assignee: Unknown");
    });

    it.each(["loading", "error"] as const)(
        "shows an ellipsis, not Unknown, for a value while the options are %s",
        (load) => {
            expect(
                describeInEnglish(
                    { field: "assignee", op: "is", values: ["u-gone"] },
                    { ...OPTIONS, load }
                )
            ).toBe("Assignee: …");
        }
    );

    it("names a column condition by the column name it holds", () => {
        expect(
            describeInEnglish({ field: "column", op: "is", values: ["QA"] })
        ).toBe("Column: QA");
    });

    it("reads a flag condition as one phrase", () => {
        expect(describeInEnglish({ field: "done", op: "isNot" })).toBe(
            "Not Done"
        );
    });

    it("asks for a value while a value condition has none", () => {
        expect(
            describeInEnglish({ field: "priority", op: "is", values: [] })
        ).toBe("Priority: choose a value");
    });
});
