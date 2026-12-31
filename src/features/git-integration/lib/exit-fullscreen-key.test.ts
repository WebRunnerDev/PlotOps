import { describe, expect, it } from "vitest";

import { isExitFullscreenKey } from "@/features/git-integration/lib/exit-fullscreen-key";

const PLAIN_F = {
    altKey: false,
    code: "KeyF",
    ctrlKey: false,
    key: "f",
    metaKey: false,
};

describe("isExitFullscreenKey", () => {
    it.each([
        ["f, English layout", PLAIN_F],
        ["а, Russian layout", { ...PLAIN_F, key: "а" }],
        ["F, Caps Lock on", { ...PLAIN_F, key: "F" }],
        ["А, Caps Lock on", { ...PLAIN_F, key: "А" }],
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
        ["the A key", { ...PLAIN_F, code: "KeyA", key: "a" }],
        ["ф, on the A key", { ...PLAIN_F, code: "KeyA", key: "ф" }],
    ])("leaves %s alone", (_label, event) => {
        expect(isExitFullscreenKey(event)).toBe(false);
    });
});
