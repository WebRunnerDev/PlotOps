/**
 * The agent scene (TASK-354) plays a loop: a person asks an AI agent for a
 * Task, the agent calls the PlotOps MCP tools, and the Task appears on a Board
 * and moves. Each step keeps what the earlier ones showed.
 */
export const AGENT_SCENE_STEPS = ["ask", "create", "move", "reply"] as const;

export type AgentSceneStep = (typeof AGENT_SCENE_STEPS)[number];

/** The step reduced motion shows: the whole story, still. */
export const AGENT_SCENE_LAST_STEP: AgentSceneStep = "reply";

const STEP_MS: Record<AgentSceneStep, number> = {
    ask: 1600,
    create: 1800,
    move: 1800,
    reply: 3200,
};

export function agentSceneStepMs(step: AgentSceneStep): number {
    return STEP_MS[step];
}

export function nextAgentSceneStep(step: AgentSceneStep): AgentSceneStep {
    const index = AGENT_SCENE_STEPS.indexOf(step);
    return AGENT_SCENE_STEPS[(index + 1) % AGENT_SCENE_STEPS.length];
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
