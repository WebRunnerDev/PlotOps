import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import { backlogDragNames } from "./backlog-drag-names";
import {
    BACKLOG_DROP_ID,
    backlogCardDragId,
    epicDropId,
    sprintDropId,
} from "./backlog-drop-target";

function names(lng: "en" | "ru") {
    return backlogDragNames({
        epics: new Map([["e1", { title: "Guest onboarding" }]]),
        sprints: [{ id: "s15", name: "Sprint 15 — Polish" }],
        t: localeTranslator(lng, "board"),
        tasks: [{ id: "t1", key: "FEAT-1" }],
    });
}

describe("backlogDragNames", () => {
    it("names a Task dragged by its row by its key", () => {
        expect(names("en").nameOf("t1")).toBe("FEAT-1");
    });

    it("names a Task dragged by its narrow-screen card by its key", () => {
        expect(names("en").nameOf(backlogCardDragId("t1"))).toBe("FEAT-1");
    });

    it.each([
        ["en", "Sprint “Sprint 15 — Polish”"],
        ["ru", "спринт «Sprint 15 — Polish»"],
    ] as const)("names a Sprint under the drag in %s", (lng, expected) => {
        expect(names(lng).targetOf(sprintDropId("s15"))).toBe(expected);
    });

    it.each([
        ["en", "Backlog"],
        ["ru", "Бэклог"],
    ] as const)("names the Backlog under the drag in %s", (lng, expected) => {
        expect(names(lng).targetOf(BACKLOG_DROP_ID)).toBe(expected);
    });

    it.each([
        ["en", "Epic “Guest onboarding”"],
        ["ru", "эпик «Guest onboarding»"],
    ] as const)("names an Epic under the drag in %s", (lng, expected) => {
        expect(names(lng).targetOf(epicDropId("e1"))).toBe(expected);
    });
});
