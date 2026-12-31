import { describe, expect, it } from "vitest";

import { checkWhatsNew } from "./whats-new-check.ts";

const PR = {
    author: { login: "someone" },
    baseRefName: "dev",
    headRefName: "feat/board-filter",
    isCrossRepository: false,
    labels: [],
    title: "Board filter",
};
const NOTE = "src/features/whats-new/upcoming/board-filter.json";
const SKIP = [{ name: "no-whats-new" }];

describe("checkWhatsNew", () => {
    it.each([
        "feat: filter the Board",
        "fix: the filter keeps its value",
        "feat(board): filter the Board",
        "fix!: drop the old filter",
        "feat(board)!: drop the old filter",
        "Fix: the filter keeps its value",
    ])("refuses a PR without a note for the commit «%s»", (commit) => {
        expect(checkWhatsNew(PR, ["chore: tidy", commit], []).ok).toBe(false);
    });

    it("refuses a PR without a note for a feat title", () => {
        const pr = { ...PR, title: "feat: filter the Board" };
        expect(checkWhatsNew(pr, ["chore: tidy"], []).ok).toBe(false);
    });

    it("names the commit, the notes folder and the label when it refuses", () => {
        const { message } = checkWhatsNew(PR, ["feat: filter the Board"], []);
        expect(message).toContain("feat: filter the Board");
        expect(message).toContain("src/features/whats-new/upcoming/");
        expect(message).toContain("no-whats-new");
    });

    it("accepts a feat with a note", () => {
        expect(checkWhatsNew(PR, ["feat: filter the Board"], [NOTE]).ok).toBe(
            true
        );
    });

    it("accepts a feat without a note under the label", () => {
        const pr = { ...PR, labels: SKIP };
        expect(checkWhatsNew(pr, ["feat: filter the Board"], []).ok).toBe(true);
    });

    it("refuses a feat without a note under another label", () => {
        const pr = { ...PR, labels: [{ name: "destructive-ok" }] };
        expect(checkWhatsNew(pr, ["feat: filter the Board"], []).ok).toBe(
            false
        );
    });

    it.each([
        "src/features/whats-new/upcoming/README.md",
        "src/features/whats-new/upcoming/old/board-filter.json",
    ])("does not take %s for a note", (file) => {
        expect(checkWhatsNew(PR, ["feat: filter the Board"], [file]).ok).toBe(
            false
        );
    });

    it.each([
        "chore: tidy",
        "test: cover the filter",
        "fixture: rename",
        "Merge branch 'dev' into fix: something",
    ])("accepts a PR whose only commit is «%s»", (commit) => {
        expect(checkWhatsNew(PR, [commit], []).ok).toBe(true);
    });

    it.each([
        ["dev -> main", { baseRefName: "main", headRefName: "dev" }],
        [
            "the release PR",
            {
                baseRefName: "main",
                headRefName: "release-please--branches--main",
            },
        ],
        ["the main -> dev sync", { headRefName: "main" }],
        ["a Dependabot PR", { author: { login: "app/dependabot" } }],
    ])("does not check %s", (_label, fields) => {
        expect(
            checkWhatsNew({ ...PR, ...fields }, ["fix: the filter"], []).ok
        ).toBe(true);
    });

    it.each([
        [
            "a fork's branch named main",
            { headRefName: "main", isCrossRepository: true },
        ],
        ["a person named dependabot", { author: { login: "dependabot" } }],
        [
            "a person's branch named dependabot/x",
            { headRefName: "dependabot/x" },
        ],
    ])("checks %s", (_label, fields) => {
        expect(
            checkWhatsNew({ ...PR, ...fields }, ["fix: the filter"], []).ok
        ).toBe(false);
    });
});
