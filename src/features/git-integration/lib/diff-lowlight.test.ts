import { describe, expect, it } from "vitest";

import { all, createLowlight } from "./diff-lowlight";
import { langFromFilename } from "./file-lang";

const lowlight = createLowlight(all);

describe("languages of a PR diff", () => {
    // `.vue` is absent: @git-diff-view/lowlight registers that grammar itself.
    it.each([
        "a.c",
        "a.cpp",
        "a.css",
        "a.dart",
        "a.ex",
        "a.go",
        "a.gradle",
        "a.groovy",
        "a.html",
        "a.java",
        "a.js",
        "a.json",
        "a.jsx",
        "a.kt",
        "a.md",
        "a.php",
        "a.proto",
        "a.ps1",
        "a.py",
        "a.rb",
        "a.rs",
        "a.scala",
        "a.scss",
        "a.sh",
        "a.sql",
        "a.svg",
        "a.toml",
        "a.ts",
        "a.tsx",
        "a.yaml",
        "a.yml",
        "Dockerfile",
        "Makefile",
        "LICENSE",
    ])("%s has a registered grammar", (filename) => {
        expect(lowlight.registered(langFromFilename(filename))).toBe(true);
    });
});
