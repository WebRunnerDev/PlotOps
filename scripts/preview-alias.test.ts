import { describe, expect, it } from "vitest";

import { previewAlias } from "./preview-alias.ts";

describe("previewAlias", () => {
    it("lowercases a branch and turns slashes into dashes", () => {
        expect(previewAlias("feat/TASK-338-observability", "plotops-web")).toBe(
            "feat-task-338-observability"
        );
    });

    it("collapses runs of other characters into one dash and trims the ends", () => {
        expect(previewAlias("_fix//foo__bar.baz-", "plotops-web")).toBe(
            "fix-foo-bar-baz"
        );
    });

    it("prefixes a letter when the branch starts with a digit", () => {
        expect(previewAlias("338-hotfix", "plotops-web")).toBe("b-338-hotfix");
    });

    it("cuts a long branch to fit one DNS label with the Worker name, ending in a hash of the branch", () => {
        const branch =
            "feat/TASK-338-observability-cloudflare-dashboard-and-waf-rules";

        const alias = previewAlias(branch, "plotops-web");

        // 63-character DNS label = alias + "-" + "plotops-web".
        expect(alias).toHaveLength(51);
        expect(alias).toMatch(
            /^feat-task-338-observability-cloudflare-dashb-[0-9a-f]{6}$/
        );
    });

    it("gives two long branches that share a prefix different aliases", () => {
        const prefix = "feat/TASK-338-observability-cloudflare-dashboard-and-";

        expect(previewAlias(`${prefix}waf`, "plotops-web")).not.toBe(
            previewAlias(`${prefix}logs`, "plotops-web")
        );
    });

    it("refuses a branch without a letter or digit", () => {
        expect(() => previewAlias("_/-", "plotops-web")).toThrow(
            /no letter or digit/
        );
    });
});
