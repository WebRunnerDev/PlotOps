import { describe, expect, it } from "vitest";

import { resolveDescriptionCommit } from "./resolve-description-commit";

// Written over MCP: the editor reads it back as `<p>Spec</p><ul>…</ul>`, so
// the editor's HTML never equals the stored text byte for byte.
const storedOverMcp = "<p>Spec</p>\n<ul><li>one</li></ul>";
const editorHtml = "<p>Spec</p><ul><li><p>one</p></li></ul>";

describe("resolveDescriptionCommit", () => {
    it("does not save a Description the editor only read back differently", () => {
        expect(
            resolveDescriptionCommit({
                current: storedOverMcp,
                edited: false,
                maxLength: 100,
                next: editorHtml,
            })
        ).toEqual({ kind: "unchanged" });
    });

    it("saves the Description once the person edited it", () => {
        expect(
            resolveDescriptionCommit({
                current: storedOverMcp,
                edited: true,
                maxLength: 100,
                next: "<p>Spec v2</p><ul><li><p>one</p></li></ul>",
            })
        ).toEqual({
            description: "<p>Spec v2</p><ul><li><p>one</p></li></ul>",
            kind: "save",
        });
    });

    it("does not save an edit that ends where it started", () => {
        expect(
            resolveDescriptionCommit({
                current: "<p>Same</p>",
                edited: true,
                maxLength: 100,
                next: "<p>Same</p>",
            })
        ).toEqual({ kind: "unchanged" });
    });

    it("clears the Description when the person emptied it", () => {
        expect(
            resolveDescriptionCommit({
                current: "<p>Old</p>",
                edited: true,
                maxLength: 100,
                next: "",
            })
        ).toEqual({ description: null, kind: "save" });
    });

    it("refuses an edited Description over the limit", () => {
        expect(
            resolveDescriptionCommit({
                current: "",
                edited: true,
                maxLength: 3,
                next: "<p>Too long</p>",
            })
        ).toEqual({ kind: "too_long" });
    });
});
