import { describe, expect, it } from "vitest";

import en from "@/app/locales/board/en.json";
import ru from "@/app/locales/board/ru.json";

import { PARENT_GATE_TOAST_KEY, TASK_DONE_TOAST_KEY } from "./task-structure";

const KEYS = new Set<string>([
    ...Object.values(PARENT_GATE_TOAST_KEY),
    ...Object.values(TASK_DONE_TOAST_KEY),
]);

function text(locale: object, key: string): unknown {
    let node: unknown = locale;
    for (const part of key.split(".")) {
        node = (node as Record<string, unknown> | undefined)?.[part];
    }
    return node;
}

describe("the toast of a refused Done, archive or delete", () => {
    it.each([
        [
            "subtasks.doneRefused",
            "A Parent Task cannot enter Done while Subtasks are not Done",
        ],
        [
            "subtasks.archiveRefused",
            "A Parent Task cannot be archived while Subtasks are still active",
        ],
        [
            "subtasks.deleteRefused",
            "A Parent Task cannot be deleted while Subtasks exist",
        ],
        [
            "taskLinks.blockedDoneRefused",
            "A Task cannot enter Done while an open blocker exists",
        ],
    ])("%s names its rule in English", (key, message) => {
        expect(KEYS).toContain(key);
        expect(text(en, key)).toBe(message);
    });

    it.each([...KEYS])("%s has a Russian text", (key) => {
        expect(text(ru, key)).toMatch(/[а-я]/i);
    });
});
