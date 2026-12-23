import { useReducedMotion } from "motion/react";

import { useServerRender } from "@/shared/lib/use-server-render";

/**
 * Whether the agent scene holds its finished frame instead of playing: with
 * reduced motion, and in the prerender, where no timer runs and a crawler or
 * a reader before the script loads gets the whole story.
 */
export function useStillScene(): boolean {
    const reducedMotion = useReducedMotion() ?? false;
    const serverRender = useServerRender();
    return reducedMotion || serverRender;
}
