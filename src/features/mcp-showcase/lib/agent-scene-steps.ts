/**
 * The agent scene (TASK-354) plays a loop: a person asks an AI agent for a
 * Task, the agent calls the PlotOps MCP tools, and the Task appears on a Board
 * and moves. A tool call is two steps: the call goes out (`…Call`), then it
 * returns and the Board shows its result. Each step keeps what the earlier
 * ones showed.
 */
export const AGENT_SCENE_STEPS = [
    "ask",
    "createCall",
    "created",
    "moveCall",
    "moved",
    "reply",
] as const;

export type AgentSceneStep = (typeof AGENT_SCENE_STEPS)[number];

/** The step reduced motion shows: the whole story, still. */
export const AGENT_SCENE_LAST_STEP: AgentSceneStep = "reply";

/** The Task the agent files in the scene; the About section names it too. */
export const SCENE_TASK_KEY = "BUG-42";

const STEP_MS: Record<AgentSceneStep, number> = {
    ask: 2800,
    createCall: 750,
    created: 1500,
    moveCall: 750,
    moved: 1500,
    reply: 3600,
};

export function agentSceneStepMs(step: AgentSceneStep): number {
    return STEP_MS[step];
}

export function nextAgentSceneStep(step: AgentSceneStep): AgentSceneStep {
    const index = AGENT_SCENE_STEPS.indexOf(step);
    // Past the last step the loop starts again.
    return AGENT_SCENE_STEPS[index + 1] ?? AGENT_SCENE_STEPS[0];
}

/** Whether the scene at `current` already shows what `step` brings. */
export function sceneStepReached(
    current: AgentSceneStep,
    step: AgentSceneStep
): boolean {
    return (
        AGENT_SCENE_STEPS.indexOf(current) >= AGENT_SCENE_STEPS.indexOf(step)
    );
}
