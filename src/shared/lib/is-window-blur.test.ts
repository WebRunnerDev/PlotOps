import { describe, expect, it } from "vitest";

import { isWindowBlur } from "./is-window-blur";

const field = { id: "field" } as unknown as Element;
const body = { id: "body" } as unknown as Element;
const button = { id: "button" } as unknown as Element;

describe("isWindowBlur", () => {
    it("is a window blur when the window loses focus and the field stays active", () => {
        expect(
            isWindowBlur({
                activeElement: field,
                field,
                hasFocus: false,
                relatedTarget: null,
            })
        ).toBe(true);
    });

    it("is a window blur when the field stays active though the document still reports focus", () => {
        expect(
            isWindowBlur({
                activeElement: field,
                field,
                hasFocus: true,
                relatedTarget: null,
            })
        ).toBe(true);
    });

    it("is not when the user clicks an empty part of the page", () => {
        expect(
            isWindowBlur({
                activeElement: body,
                field,
                hasFocus: true,
                relatedTarget: null,
            })
        ).toBe(false);
    });

    it("is not when focus moves to another control on the page", () => {
        expect(
            isWindowBlur({
                activeElement: button,
                field,
                hasFocus: true,
                relatedTarget: button,
            })
        ).toBe(false);
    });
});
