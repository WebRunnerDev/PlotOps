import i18next from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastWarning = vi.fn();

vi.mock("sonner", () => ({
    toast: {
        error: (...arguments_: unknown[]) => toastError(...arguments_),
        success: (...arguments_: unknown[]) => toastSuccess(...arguments_),
        warning: (...arguments_: unknown[]) => toastWarning(...arguments_),
    },
}));

import { runEachSettledChildrenFirst } from "./run-each-settled";
import { parentDeleteRefusalError } from "./task-structure";
import {
    type BulkOutcomeToastKeys,
    toastBulkOutcome,
} from "./toast-bulk-outcome";

const DELETE_KEYS: BulkOutcomeToastKeys = {
    done: "archive.deletedCount",
    failedCount: "archive.deleteFailedCount",
    failedOne: "tasks.deleteFailed",
    partly: "archive.deletedPartly",
};
const RESTORE_KEYS: BulkOutcomeToastKeys = {
    done: "archive.restoredCount",
    failedCount: "archive.restoreFailedCount",
    failedOne: "archive.restoreFailed",
    partly: "archive.restoredPartly",
};

function parentDeleteRefused() {
    return new Error("A Parent Task cannot be deleted while Subtasks exist");
}

function translator(lng: "en" | "ru") {
    const instance = i18next.createInstance();
    void instance.init({
        defaultNS: "board",
        initAsync: false,
        lng,
        resources: { en: { board: boardEn }, ru: { board: boardRu } },
    });
    return (key: string, options?: Record<string, unknown>) =>
        instance.t(key, options);
}

describe("toastBulkOutcome", () => {
    beforeEach(() => {
        toastSuccess.mockClear();
        toastError.mockClear();
        toastWarning.mockClear();
    });

    it("reports success when every Task went through", () => {
        toastBulkOutcome(
            translator("en"),
            { done: ["a"], errors: new Map(), failed: [] },
            RESTORE_KEYS
        );

        expect(toastSuccess).toHaveBeenCalledWith("Restored 1 task");
        expect(toastError).not.toHaveBeenCalled();
        expect(toastWarning).not.toHaveBeenCalled();
    });

    it("reports an error for one or several Tasks when none went through", () => {
        const en = translator("en");

        toastBulkOutcome(
            en,
            { done: [], errors: new Map(), failed: ["a"] },
            RESTORE_KEYS
        );
        toastBulkOutcome(
            en,
            { done: [], errors: new Map(), failed: ["a", "b"] },
            RESTORE_KEYS
        );

        expect(toastError.mock.calls.map((call) => call[0])).toEqual([
            "Could not restore this task",
            "Could not restore 2 tasks",
        ]);
        expect(toastSuccess).not.toHaveBeenCalled();
    });

    it("reports the counts when some failed, in the singular for one", () => {
        toastBulkOutcome(
            translator("en"),
            { done: ["a", "b"], errors: new Map(), failed: ["c"] },
            RESTORE_KEYS
        );
        toastBulkOutcome(
            translator("ru"),
            { done: ["a"], errors: new Map(), failed: ["b", "c"] },
            RESTORE_KEYS
        );

        expect(toastWarning.mock.calls.map((call) => call[0])).toEqual([
            "Restored 2 of 3 tasks. 1 could not be restored and stays selected.",
            "Восстановлено задач: 1 из 3. Не удалось восстановить: 2 — выделение сохранено.",
        ]);
    });

    it("says why when the server refused a Parent Task with Subtasks (#453)", () => {
        // e.g. its archived Subtask sits on another Board, so the client
        // check could not see it.
        const refusal = new Error(
            "A Parent Task cannot be deleted while Subtasks exist"
        );
        const en = translator("en");

        toastBulkOutcome(
            en,
            {
                done: ["a"],
                errors: new Map([["parent", refusal]]),
                failed: ["parent"],
            },
            DELETE_KEYS
        );
        toastBulkOutcome(
            en,
            {
                done: [],
                errors: new Map([["parent", refusal]]),
                failed: ["parent"],
            },
            DELETE_KEYS
        );

        expect(toastWarning).toHaveBeenCalledWith(
            "Deleted 1 of 2 tasks. 1 could not be deleted and stays selected.",
            {
                description:
                    "A Parent Task cannot be deleted while Subtasks exist",
            }
        );
        expect(toastError).toHaveBeenCalledWith("Could not delete this task", {
            description: "A Parent Task cannot be deleted while Subtasks exist",
        });
        expect(toastSuccess).not.toHaveBeenCalled();
    });

    it("bulk delete goes on past a Parent Task the client gate refused, and says why (#453)", async () => {
        // The Parent's Subtask "child_2" is not in the selection.
        const tasks = [
            { id: "parent", isDone: false },
            { id: "child_1", isDone: false, parentId: "parent" },
            { id: "child_2", isDone: false, parentId: "parent" },
            { id: "other", isDone: false },
        ];
        const selected = ["parent", "child_1", "other"];
        const concurrentIds = new Set(selected);

        const { done, errors, failed } = await runEachSettledChildrenFirst(
            selected,
            tasks,
            async () => {},
            {
                refuse: (id) =>
                    parentDeleteRefusalError(id, tasks, { concurrentIds }),
            }
        );
        toastBulkOutcome(
            translator("en"),
            { done, errors, failed },
            DELETE_KEYS
        );

        expect(failed).toEqual(["parent"]);
        expect(toastWarning).toHaveBeenCalledWith(
            "Deleted 2 of 3 tasks. 1 could not be deleted and stays selected.",
            {
                description:
                    "A Parent Task cannot be deleted while Subtasks exist",
            }
        );
    });

    it("adds no reason when no failure was a Parent Task refusal", () => {
        toastBulkOutcome(
            translator("en"),
            {
                done: [],
                errors: new Map([["a", new Error("network down")]]),
                failed: ["a"],
            },
            DELETE_KEYS
        );

        expect(toastError).toHaveBeenCalledWith(
            "Could not delete this task",
            undefined
        );
    });

    describe("names the refused Parent Tasks by key (#453)", () => {
        const keys: Record<string, string> = {
            a: "WEB-1",
            b: "WEB-2",
            c: "WEB-3",
            d: "WEB-4",
            e: "WEB-5",
            other: "WEB-9",
        };
        const taskKey = (id: string) => keys[id];

        it("one refused Parent Task", () => {
            toastBulkOutcome(
                translator("en"),
                {
                    done: ["other"],
                    errors: new Map([["a", parentDeleteRefused()]]),
                    failed: ["a"],
                },
                DELETE_KEYS,
                { taskKey }
            );

            expect(toastWarning).toHaveBeenCalledWith(
                "Deleted 1 of 2 tasks. 1 could not be deleted and stays selected.",
                {
                    description:
                        "A Parent Task cannot be deleted while Subtasks exist: WEB-1",
                }
            );
        });

        it("several: the first three, then how many more, in English and Russian", () => {
            const outcome = {
                done: [],
                errors: new Map<string, unknown>([
                    ["a", parentDeleteRefused()],
                    ["b", parentDeleteRefused()],
                    ["c", parentDeleteRefused()],
                    ["d", parentDeleteRefused()],
                    ["e", parentDeleteRefused()],
                    ["other", new Error("network down")],
                ]),
                failed: ["a", "b", "c", "d", "e", "other"],
            };

            toastBulkOutcome(translator("en"), outcome, DELETE_KEYS, {
                taskKey,
            });
            toastBulkOutcome(translator("ru"), outcome, DELETE_KEYS, {
                taskKey,
            });

            expect(toastError).toHaveBeenNthCalledWith(
                1,
                "Could not delete 6 tasks",
                {
                    description:
                        "A Parent Task cannot be deleted while Subtasks exist: WEB-1, WEB-2, WEB-3 and 2 more",
                }
            );
            expect(toastError).toHaveBeenNthCalledWith(
                2,
                "Не удалось удалить 6 задач",
                {
                    description:
                        "Родительскую задачу нельзя удалить, пока существуют подзадачи: WEB-1, WEB-2, WEB-3 и ещё 2",
                }
            );
        });

        it("a refused Parent Task whose key is unknown leaves only the reason", () => {
            toastBulkOutcome(
                translator("en"),
                {
                    done: [],
                    errors: new Map([["unknown", parentDeleteRefused()]]),
                    failed: ["unknown"],
                },
                DELETE_KEYS,
                { taskKey }
            );

            expect(toastError).toHaveBeenCalledWith(
                "Could not delete this task",
                {
                    description:
                        "A Parent Task cannot be deleted while Subtasks exist",
                }
            );
        });
    });
});
