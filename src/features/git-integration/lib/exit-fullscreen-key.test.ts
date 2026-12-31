import { describe, expect, it } from "vitest";

import { isExitFullscreenKey } from "@/features/git-integration/lib/exit-fullscreen-key";

const PLAIN_F = {
    altKey: false,
    code: "KeyF",
    ctrlKey: false,
    key: "f",
    metaKey: false,
    target: null,
};

const inField = (field: Partial<HTMLElement>) => field as EventTarget;

describe("isExitFullscreenKey", () => {
    it.each([
        ["f, English layout", PLAIN_F],
        ["а, Russian layout", { ...PLAIN_F, key: "а" }],
        ["F, Caps Lock on", { ...PLAIN_F, key: "F" }],
        ["А, Caps Lock on", { ...PLAIN_F, key: "А" }],
        [
            "а on a focused button",
            { ...PLAIN_F, key: "а", target: inField({ tagName: "BUTTON" }) },
        ],
        ["f with no physical code", { ...PLAIN_F, code: "" }],
        ["а with no physical code", { ...PLAIN_F, code: "", key: "а" }],
    ])("takes %s", (_label, event) => {
        expect(isExitFullscreenKey(event)).toBe(true);
    });

    it.each([
        ["Ctrl+F", { ...PLAIN_F, ctrlKey: true }],
        ["Ctrl+А", { ...PLAIN_F, ctrlKey: true, key: "а" }],
        ["Cmd+F", { ...PLAIN_F, metaKey: true }],
        ["Cmd+А", { ...PLAIN_F, key: "а", metaKey: true }],
        ["Alt+F", { ...PLAIN_F, altKey: true }],
        ["Alt+А", { ...PLAIN_F, altKey: true, key: "а" }],
        [
            "а typed in an input",
            { ...PLAIN_F, key: "а", target: inField({ tagName: "INPUT" }) },
        ],
        [
            "f typed in a textarea",
            { ...PLAIN_F, target: inField({ tagName: "TEXTAREA" }) },
        ],
        [
            "а typed in rich text",
            {
                ...PLAIN_F,
                key: "а",
                target: inField({ isContentEditable: true, tagName: "DIV" }),
            },
        ],
        ["the A key", { ...PLAIN_F, code: "KeyA", key: "a" }],
        ["ф, on the A key", { ...PLAIN_F, code: "KeyA", key: "ф" }],
    ])("leaves %s alone", (_label, event) => {
        expect(isExitFullscreenKey(event)).toBe(false);
    });
});
