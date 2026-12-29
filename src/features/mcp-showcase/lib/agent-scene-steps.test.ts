import { describe, expect, it } from "vitest";

import en from "@/app/locales/about/en.json";
import ru from "@/app/locales/about/ru.json";

import {
    agentSceneStepMs,
    nextAgentSceneStep,
    SCENE_TASK_KEY,
    sceneStepReached,
} from "./agent-scene-steps";
import { TYPING_MS_PER_CHAR } from "./typed-text";

/** Time to read a line once it has typed itself out. */
const READ_MS = 600;

describe("nextAgentSceneStep", () => {
    it.each([
        ["ask", "createCall"],
        ["createCall", "created"],
        ["created", "moveCall"],
        ["moveCall", "moved"],
        ["moved", "reply"],
        ["reply", "ask"],
    ] as const)("goes from %s to %s", (step, next) => {
        expect(nextAgentSceneStep(step)).toBe(next);
    });
});

describe("sceneStepReached", () => {
    it.each([
        ["ask", "ask", true],
        ["ask", "createCall", false],
        ["created", "createCall", true],
        ["created", "moved", false],
        ["reply", "ask", true],
    ] as const)("at %s has reached %s: %s", (current, step, reached) => {
        expect(sceneStepReached(current, step)).toBe(reached);
    });
});

describe("agentSceneStepMs", () => {
    it.each([
        ["en", en.mcp.scene.ask],
        ["ru", ru.mcp.scene.ask],
    ])("holds the ask until the %s ask is typed and read", (_lang, ask) => {
        expect(agentSceneStepMs("ask")).toBeGreaterThanOrEqual(
            ask.length * TYPING_MS_PER_CHAR + READ_MS
        );
    });

    it.each([
        ["en", en.mcp.scene.reply],
        ["ru", ru.mcp.scene.reply],
    ])(
        "holds the reply until the %s reply is typed and read",
        (_lang, reply) => {
            const shown = reply.replace("{{key}}", () => SCENE_TASK_KEY);

            expect(agentSceneStepMs("reply")).toBeGreaterThanOrEqual(
                shown.length * TYPING_MS_PER_CHAR + READ_MS
            );
        }
    );

    it.each(["created", "moved"] as const)(
        "holds %s long enough to watch the Board change",
        (step) => {
            expect(agentSceneStepMs(step)).toBeGreaterThanOrEqual(1000);
        }
    );
});
