"use client";

import {
    animate,
    type Transition,
    useMotionValue,
    useReducedMotion,
} from "motion/react";
import { useEffect, useRef } from "react";

import { DEFAULT_CHART_ENTER_TRANSITION } from "./animation";

/** Drives 0→1 enter progress using the studio motion transition (spring or tween). */
export function useMountProgress(
    enterTransition: Transition | undefined,
    delaySeconds: number,
    replayKey: number | string
) {
    const reducedMotion = useReducedMotion();
    // `animate()` on a bare value skips MotionConfig: with reduced motion,
    // start at the end.
    const progress = useMotionValue(reducedMotion ? 1 : 0);
    const transitionReference = useRef(enterTransition);
    transitionReference.current = enterTransition;

    // replayKey intentionally retriggers enter when motion settings change
    // biome-ignore lint/correctness/useExhaustiveDependencies: replayKey
    useEffect(() => {
        if (reducedMotion) {
            progress.set(1);
            return;
        }
        progress.set(0);
        const controls = animate(progress, 1, {
            ...(transitionReference.current ?? DEFAULT_CHART_ENTER_TRANSITION),
            delay: delaySeconds,
        });
        return () => controls.stop();
    }, [delaySeconds, progress, reducedMotion, replayKey]);

    return progress;
}
