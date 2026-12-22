import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import {
    AGENT_SCENE_LAST_STEP,
    type AgentSceneStep,
    agentSceneStepMs,
    nextAgentSceneStep,
} from "../lib/agent-scene-steps";

/**
 * The agent scene's current step, looping. With reduced motion it stays on
 * the last step, which shows the whole story, and runs no timer.
 */
export function useAgentSceneStep(): AgentSceneStep {
    const reducedMotion = useReducedMotion() ?? false;
    const [step, setStep] = useState<AgentSceneStep>("ask");

    useEffect(() => {
        if (reducedMotion) return;
        const timer = setTimeout(() => {
            setStep(nextAgentSceneStep);
        }, agentSceneStepMs(step));
        return () => {
            clearTimeout(timer);
        };
    }, [reducedMotion, step]);

    return reducedMotion ? AGENT_SCENE_LAST_STEP : step;
}
