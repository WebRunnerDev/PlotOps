import { describe, expect, it } from "vitest";

import type { GitCommit } from "@/features/git-integration/api/github-git-api";

import {
    commitsByRepository,
    commitSearchQuery,
} from "./task-key-commit-search";

function commit(sha: string, message: string): GitCommit {
    return {
        author: { avatar_url: null, date: null, login: null, name: null },
        message,
        sha,
        url: "",
    };
}

describe("commitSearchQuery", () => {
    it("asks for every Repository in one query", () => {
        expect(commitSearchQuery(["acme/web", "acme/api"], "TASK-1").q).toBe(
            "repo:acme/web repo:acme/api TASK-1"
        );
    });

    it.each([
        [1, "20"],
        [3, "60"],
        [8, "100"],
    ])("%i Repositories ask for %s commits", (count, perPage) => {
        const names = Array.from(
            { length: count },
            (_, index) => `acme/r${index}`
        );

        expect(commitSearchQuery(names, "TASK-1").per_page).toBe(perPage);
    });
});

describe("commitsByRepository", () => {
    const names = ["Acme/Web", "acme/api"];

    it("puts each commit under the Repository GitHub reports", () => {
        const result = commitsByRepository(
            [
                { commit: commit("a", "TASK-1: web"), repository: "Acme/Web" },
                { commit: commit("b", "TASK-1: api"), repository: "acme/api" },
            ],
            names,
            "TASK-1"
        );

        expect(result["Acme/Web"]?.map((c) => c.sha)).toEqual(["a"]);
        expect(result["acme/api"]?.map((c) => c.sha)).toEqual(["b"]);
    });

    it("matches a Repository name in another letter case", () => {
        const result = commitsByRepository(
            [{ commit: commit("a", "TASK-1: web"), repository: "acme/web" }],
            names,
            "TASK-1"
        );

        expect(result["Acme/Web"]?.map((c) => c.sha)).toEqual(["a"]);
    });

    it("drops a commit whose message does not name the Task key", () => {
        const result = commitsByRepository(
            [{ commit: commit("a", "TASK-10: other"), repository: "acme/api" }],
            names,
            "TASK-1"
        );

        expect(result["acme/api"]).toEqual([]);
    });

    it("gives every Repository a list, empty when nothing matched", () => {
        expect(commitsByRepository([], names, "TASK-1")).toEqual({
            "acme/api": [],
            "Acme/Web": [],
        });
    });
});
