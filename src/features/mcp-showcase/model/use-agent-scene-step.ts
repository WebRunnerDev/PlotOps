import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import {
    AGENT_SCENE_LAST_STEP,
    AGENT_SCENE_STEPS,
    type AgentSceneStep,
    agentSceneStepMs,
    nextAgentSceneStep,
} from "../lib/agent-scene-steps";

const FIRST_STEP = AGENT_SCENE_STEPS[0];

/**
 * The agent scene's current step, looping while `playing` (the scene is on
 * screen). Paused, it holds the first step and runs no timer, so the story
 * starts over when the scene comes back into view. With reduced motion it
 * stays on the last step, which shows the whole story, and runs no timer.
 */
export function useAgentSceneStep(playing: boolean): AgentSceneStep {
    const reducedMotion = useReducedMotion() ?? false;
    const [step, setStep] = useState<AgentSceneStep>(FIRST_STEP);
    const [wasPlaying, setWasPlaying] = useState(playing);
    if (playing !== wasPlaying) {
        setWasPlaying(playing);
        setStep(FIRST_STEP);
    }
    const running = playing && !reducedMotion;

    useEffect(() => {
        if (!running) return;
        const timer = setTimeout(() => {
            setStep(nextAgentSceneStep);
        }, agentSceneStepMs(step));
        return () => {
            clearTimeout(timer);
        };
    }, [running, step]);

    return reducedMotion ? AGENT_SCENE_LAST_STEP : step;
}
