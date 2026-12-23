import { describe, expect, it } from "vitest";

import { editorAttributes } from "./editor-attributes";

const ariaOf = (attributes: Record<string, string>) => {
    const aria = { ...attributes };
    delete aria.class;
    return aria;
};

describe("editorAttributes", () => {
    it("names an editable editor by the label on screen", () => {
        expect(
            ariaOf(
                editorAttributes({
                    ariaLabel: "Description",
                    ariaLabelledBy: "task-description-label",
                    compact: false,
                    id: "task-description",
                    readOnly: false,
                })
            )
        ).toEqual({
            "aria-labelledby": "task-description-label",
            "aria-multiline": "true",
            id: "task-description",
            role: "textbox",
        });
    });

    it("names an editable editor by text when no label is on screen", () => {
        expect(
            ariaOf(
                editorAttributes({
                    ariaLabel: "New comment",
                    compact: true,
                    readOnly: false,
                })
            )
        ).toEqual({
            "aria-label": "New comment",
            "aria-multiline": "true",
            role: "textbox",
        });
    });

    it("keeps a read-only editor a named textbox, marked read-only", () => {
        expect(
            ariaOf(
                editorAttributes({
                    ariaLabelledBy: "task-description-label",
                    compact: false,
                    id: "task-description",
                    readOnly: true,
                })
            )
        ).toEqual({
            "aria-labelledby": "task-description-label",
            "aria-multiline": "true",
            "aria-readonly": "true",
            id: "task-description",
            role: "textbox",
        });
    });
});
