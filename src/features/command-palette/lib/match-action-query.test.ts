import { describe, expect, it } from "vitest";

import {
    matchesArchiveQuery,
    matchesJumpQuery,
} from "@/features/command-palette/lib/match-action-query";

const t = (key: string, options?: Record<string, string>) =>
    key === "command:goToParent"
        ? "Go to Parent Task"
        : `Go to blocking Task ${options?.key ?? ""}`;

describe("matchesArchiveQuery", () => {
    it.each([
        ["an empty query", "", true],
        ["the label", "open arch", true],
        ["the word in English", "archived", true],
        ["the word in Russian", "архив", true],
        ["something else", "sprint", false],
    ])("%s", (_title, query, expected) => {
        expect(matchesArchiveQuery("Open Archive", query)).toBe(expected);
    });
});

describe("matchesJumpQuery", () => {
    it.each([
        ["parent", "an empty query", "", true],
        ["parent", "the label", "go to parent", true],
        ["parent", "the target's key", "feat-1", true],
        ["parent", "a keyword in Russian", "родитель", true],
        ["parent", "the other jump's keyword", "blocker", false],
        ["blocker", "a keyword", "blocker", true],
        ["blocker", "the other jump's keyword", "subtask", false],
    ] as const)("%s: %s", (kind, _title, query, expected) => {
        expect(matchesJumpQuery(kind, "FEAT-1", query, t)).toBe(expected);
    });
});
