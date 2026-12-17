import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { resolveDiffLowlight } from "./vite-diff-languages.ts";

const nodeModules = path.resolve(import.meta.dirname, "..", "node_modules");
const LIBRARY = path.join(
    nodeModules,
    "@git-diff-view/lowlight/dist/esm/index.mjs"
);

describe("resolveDiffLowlight", () => {
    it("gives the diff viewer's highlighter our set of grammars", () => {
        expect(resolveDiffLowlight("lowlight", LIBRARY)).toMatch(
            /\/src\/features\/git-integration\/lib\/diff-lowlight\.ts$/
        );
    });

    it("leaves lowlight alone for every other importer", () => {
        expect(
            resolveDiffLowlight(
                "lowlight",
                "/repo/src/shared/ui/rich-text-editor/a.ts"
            )
        ).toBeUndefined();
    });

    it("leaves the highlighter's other imports alone", () => {
        expect(resolveDiffLowlight("react", LIBRARY)).toBeUndefined();
    });

    // An upgrade that imports grammars another way would bring all 190 back
    // without an error.
    it("still matches how the installed highlighter imports its grammars", () => {
        expect(readFileSync(LIBRARY, "utf8")).toMatch(
            /^import \{ createLowlight, all \} from 'lowlight';$/m
        );
    });
});
