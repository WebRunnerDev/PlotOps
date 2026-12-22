import { type AgentSceneStep, sceneStepReached } from "./agent-scene-steps";

/**
 * A chat line in the agent scene types itself out during its own step:
 * empty before it, typing during it, whole after it.
 */
export type TypingPhase = "before" | "done" | "typing";

/** One character per tick: a quick, readable typing pace. */
export const TYPING_MS_PER_CHAR = 34;

/** The part of `text` a line shows after `count` typed characters. */
export function typedText(
    text: string,
    phase: TypingPhase,
    count: number
): string {
    if (phase === "done") return text;
    if (phase === "before") return "";
    return text.slice(0, count);
}

/**
 * The phase of a line typed at `typedAt` while the scene is at `current`.
 * A paused scene types nothing yet: it starts when it plays.
 */
export function typingPhase(
    current: AgentSceneStep,
    typedAt: AgentSceneStep,
    playing: boolean
): TypingPhase {
    if (current === typedAt) return playing ? "typing" : "before";
    return sceneStepReached(current, typedAt) ? "done" : "before";
}
