import { describe, expect, it } from "vitest";

import { all, createLowlight } from "./diff-lowlight";
import { LANG_BY_EXTENSION, langFromFilename } from "./file-lang";

const lowlight = createLowlight(all);

// @git-diff-view/lowlight registers the `vue` grammar itself.
const mappedExtensions = Object.keys(LANG_BY_EXTENSION).filter(
    (extension) => extension !== "vue"
);

describe("languages of a PR diff", () => {
    it.each([
        ...mappedExtensions.map((extension) => `a.${extension}`),
        "Dockerfile",
        "Makefile",
        "LICENSE",
        // Not mapped: the extension itself is the grammar's name or alias.
        "a.dart",
        "a.ex",
        "a.gradle",
        "a.groovy",
        "a.proto",
        "a.ps1",
        "a.scala",
    ])("%s has a registered grammar", (filename) => {
        expect(lowlight.registered(langFromFilename(filename))).toBe(true);
    });
});
