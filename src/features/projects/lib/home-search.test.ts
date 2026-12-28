import { describe, expect, it } from "vitest";

import type { Project } from "@/features/projects/model/types";

import { matchesSearch, projectSearchTexts } from "./home-search";

describe("matchesSearch", () => {
    it.each([
        { case: "part of a name", query: "lot", texts: ["PlotOps"] },
        { case: "another letter case", query: "КОМ", texts: ["Моя команда"] },
        {
            case: "words in another order",
            query: "app web",
            texts: ["Web App"],
        },
        {
            case: "words from two texts",
            query: "ops acme",
            texts: ["Ops", "acme/x"],
        },
        { case: "spaces around the search", query: "  ops ", texts: ["Ops"] },
        { case: "an empty search", query: "", texts: ["Ops"] },
    ])("finds $case", ({ query, texts }) => {
        expect(matchesSearch(texts, query)).toBe(true);
    });

    it("does not find a text that has only one of two words", () => {
        expect(matchesSearch(["Web App"], "web api")).toBe(false);
    });
});

describe("projectSearchTexts", () => {
    it("gives the name and every Repository's full name", () => {
        const project = {
            name: "Shop",
            repositories: [
                { github_full_name: "acme/web" },
                { github_full_name: "acme/api" },
            ],
        } as Project;
        expect(projectSearchTexts(project)).toEqual([
            "Shop",
            "acme/web",
            "acme/api",
        ]);
    });
});
