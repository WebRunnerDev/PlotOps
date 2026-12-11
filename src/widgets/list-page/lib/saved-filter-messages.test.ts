import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

import {
    savedFilterDialogError,
    savedFilterWriteFailedMessage,
} from "./saved-filter-messages";

const en = localeTranslator("en", "board");
const ru = localeTranslator("ru", "board");

const REFUSED = { code: "42501", message: "Saved filter not found" };
const NETWORK = new TypeError("Failed to fetch");
const CAP = { code: "P0001", hint: "saved_filters_cap" };

describe("savedFilterWriteFailedMessage", () => {
    it.each<["delete" | "save", string, unknown, string]>([
        [
            "delete",
            "a refused write",
            REFUSED,
            "Could not delete the filter: it was deleted meanwhile, or you can no longer change it.",
        ],
        ["delete", "a network error", NETWORK, "Could not delete the filter."],
        [
            "save",
            "a refused write",
            REFUSED,
            "You can't do this: the filter may no longer be available to you.",
        ],
        ["save", "a network error", NETWORK, "Could not save the filter."],
    ])("words a %s that met %s", (action, _, error, message) => {
        expect(savedFilterWriteFailedMessage(en, action, error)).toBe(message);
    });

    it("words a refused delete in Russian", () => {
        expect(savedFilterWriteFailedMessage(ru, "delete", REFUSED)).toBe(
            "Не удалось удалить фильтр: его уже удалили, или вы больше не можете его менять."
        );
    });
});

describe("savedFilterDialogError", () => {
    it.each<[string, unknown, "personal" | "team", string]>([
        [
            "the team cap for a team filter",
            CAP,
            "team",
            "Limit reached: the Project holds 50 filters for the Team. Delete one that is no longer needed.",
        ],
        [
            "the personal cap for a personal filter",
            CAP,
            "personal",
            "Limit reached: 50 of your personal filters in this Project. Delete one you no longer need.",
        ],
        [
            "a taken name",
            { code: "23505" },
            "team",
            "A filter with this name already exists.",
        ],
        [
            "a refused write",
            REFUSED,
            "team",
            "You can't do this: the filter may no longer be available to you.",
        ],
        [
            "a network error",
            NETWORK,
            "team",
            "Could not save the filter. Try again.",
        ],
    ])("words %s", (_, error, visibility, message) => {
        expect(
            en(
                `list.savedFilters.errors.${savedFilterDialogError(error, visibility)}`
            )
        ).toBe(message);
    });

    it.each<["personal" | "team", string]>([
        [
            "team",
            "Достигнут предел: в проекте 50 фильтров для Команды. Удалите ненужный.",
        ],
        [
            "personal",
            "Достигнут предел: 50 ваших личных фильтров в этом проекте. Удалите ненужный.",
        ],
    ])("words the cap of a %s filter in Russian", (visibility, message) => {
        expect(
            ru(
                `list.savedFilters.errors.${savedFilterDialogError(CAP, visibility)}`
            )
        ).toBe(message);
    });
});
