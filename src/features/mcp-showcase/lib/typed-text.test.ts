import { describe, expect, it } from "vitest";

import { typedText, typingPhase } from "./typed-text";

describe("typingPhase", () => {
    it.each([
        ["ask", "ask", true, "typing"],
        ["ask", "ask", false, "before"],
        ["created", "ask", true, "done"],
        ["created", "ask", false, "done"],
        ["moved", "reply", true, "before"],
        ["reply", "reply", true, "typing"],
    ] as const)(
        "at %s, a line typed at %s while playing is %s: %s",
        (current, typedAt, playing, phase) => {
            expect(typingPhase(current, typedAt, playing)).toBe(phase);
        }
    );
});

describe("typedText", () => {
    it.each([
        ["before", 3, ""],
        ["typing", 3, "Fil"],
        ["typing", 99, "File a bug"],
        ["done", 0, "File a bug"],
    ] as const)(
        "in phase %s after %i characters shows %j",
        (phase, count, shown) => {
            expect(typedText("File a bug", phase, count)).toBe(shown);
        }
    );
});
