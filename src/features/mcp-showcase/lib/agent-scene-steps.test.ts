import { describe, expect, it } from "vitest";

import {
    AGENT_SCENE_STEPS,
    agentSceneStepMs,
    nextAgentSceneStep,
    sceneStepReached,
} from "./agent-scene-steps";

describe("nextAgentSceneStep", () => {
    it.each([
        ["ask", "create"],
        ["create", "move"],
        ["move", "reply"],
        ["reply", "ask"],
    ] as const)("goes from %s to %s", (step, next) => {
        expect(nextAgentSceneStep(step)).toBe(next);
    });
});

describe("sceneStepReached", () => {
    it.each([
        ["ask", "ask", true],
        ["ask", "create", false],
        ["move", "create", true],
        ["move", "reply", false],
        ["reply", "ask", true],
    ] as const)("at %s has reached %s: %s", (current, step, reached) => {
        expect(sceneStepReached(current, step)).toBe(reached);
    });
});

describe("agentSceneStepMs", () => {
    it.each(AGENT_SCENE_STEPS)("holds %s long enough to read", (step) => {
        expect(agentSceneStepMs(step)).toBeGreaterThanOrEqual(1000);
    });
});
