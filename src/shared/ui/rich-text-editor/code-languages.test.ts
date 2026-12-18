import { describe, expect, it } from "vitest";

import { codeBlockLowlight } from "./code-languages";

describe("codeBlockLowlight", () => {
    it.each([
        ["bash", "if true; then echo hi; fi"],
        ["console", "$ npm install"],
        ["css", "a { color: red; }"],
        ["diff", "+ added"],
        ["html", "<b>hi</b>"],
        ["js", "const a = 1;"],
        ["json", '{ "a": 1 }'],
        ["md", "# Title"],
        ["py", "def f(): pass"],
        ["sh", "if true; then echo hi; fi"],
        ["sql", "select 1 from a"],
        ["toml", "a = 1"],
        ["ts", "const a: string = b;"],
        ["tsx", "const a: string = b;"],
        ["yml", "a: 1"],
    ])("colours a %s block", (language, code) => {
        const { children } = codeBlockLowlight.highlight(language, code);

        expect(children.some((node) => node.type === "element")).toBe(true);
    });

    it("colours a block in an unregistered language by auto-detection", () => {
        expect(codeBlockLowlight.registered("java")).toBe(false);
        expect(
            codeBlockLowlight.highlightAuto("const a = () => null;").children
        ).not.toHaveLength(1);
    });
});
