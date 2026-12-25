"use client";

import {
    animate,
    motion,
    useMotionValue,
    useReducedMotion,
    useTransform,
} from "motion/react";
import { useEffect, useId } from "react";

import type { ChartPhase } from "./chart-phase";

import {
    chartCssVars as chartCssVariables,
    useChartStable,
} from "./chart-context";
import {
    fadeGradientStops,
    resolveFadeSides,
    viewportFadeGradientAttrs as viewportFadeGradientAttributes,
} from "./fade-edges";
import {
    LINE_LOADING_PULSE_CYCLE_S,
    LINE_LOADING_PULSE_EASE,
} from "./line-loading-timing";

const CLIP_PADDING = 10;

export type LineLoadingPulseMode = "enter" | "exit" | "loop";

export interface LineLoadingPulseStrokeProperties {
    /** Bumps to restart loop cycles without remounting the stroke. */
    loopEpoch?: number;
    mode?: LineLoadingPulseMode;
    onCycleComplete?: () => void;
    pathD: string;
    stroke?: string;
    /** Stroke opacity for the animated segment. Default: 0.5 */
    strokeOpacity?: number;
    strokeWidth?: number;
}

export function LineLoadingPulseStroke({
    loopEpoch = 0,
    mode = "loop",
    onCycleComplete,
    pathD,
    stroke = chartCssVariables.foreground,
    strokeOpacity = 0.5,
    strokeWidth = 2.5,
}: LineLoadingPulseStrokeProperties) {
    const { innerHeight, innerWidth } = useChartStable();
    const reactId = useId();
    const clipPathId = `line-loading-clip-${reactId}`;
    const gradientId = `line-loading-gradient-${reactId}`;
    const fadeStops = fadeGradientStops(resolveFadeSides(true));
    const clipHeight = innerHeight + CLIP_PADDING * 2;
    const { clipWidth, clipX } = useGrowExitClip(
        innerWidth,
        mode,
        loopEpoch,
        onCycleComplete
    );

    if (innerWidth <= 0) {
        return null;
    }

    return (
        <>
            <defs>
                <clipPath id={clipPathId}>
                    <motion.rect
                        height={clipHeight}
                        style={{ width: clipWidth, x: clipX }}
                        y={-CLIP_PADDING}
                    />
                </clipPath>
                <linearGradient
                    id={gradientId}
                    {...viewportFadeGradientAttributes(innerWidth)}
                >
                    {fadeStops.map((stop) => (
                        <stop
                            key={stop.offset}
                            offset={stop.offset}
                            stopColor={stroke}
                            stopOpacity={stop.opacity}
                        />
                    ))}
                </linearGradient>
            </defs>
            <path
                clipPath={`url(#${clipPathId})`}
                d={pathD}
                fill="none"
                opacity={strokeOpacity}
                stroke={`url(#${gradientId})`}
                strokeLinecap="round"
                strokeWidth={strokeWidth}
            />
        </>
    );
}

export function resolveLineLoadingPulseMode(
    phase: ChartPhase
): LineLoadingPulseMode | null {
    switch (phase) {
        case "exiting": {
            return "exit";
        }
        case "loading": {
            return "loop";
        }
        case "revealingLoading": {
            return "enter";
        }
        default: {
            return null;
        }
    }
}

export function useGrowExitClip(
    innerWidth: number,
    mode: LineLoadingPulseMode,
    loopEpoch: number,
    onComplete?: () => void
) {
    const reducedMotion = useReducedMotion();
    const progress = useMotionValue(0);
    const paddedFullWidth = innerWidth + CLIP_PADDING * 2;
    const rightEdge = innerWidth + CLIP_PADDING;

    const clipWidth = useTransform(progress, (p) => {
        if (p <= 0.5) {
            return (p / 0.5) * paddedFullWidth;
        }
        const shrink = (p - 0.5) / 0.5;
        return (1 - shrink) * paddedFullWidth;
    });

    const clipX = useTransform(progress, (p) => {
        if (p <= 0.5) {
            return -CLIP_PADDING;
        }
        const shrink = (p - 0.5) / 0.5;
        return rightEdge - (1 - shrink) * paddedFullWidth;
    });

    // biome-ignore lint/correctness/useExhaustiveDependencies: loopEpoch restarts pulse when orchestrator advances
    useEffect(() => {
        if (innerWidth <= 0) {
            return undefined;
        }

        const halfCycleS = LINE_LOADING_PULSE_CYCLE_S / 2;
        let cancelled = false;
        let controls: ReturnType<typeof animate> | undefined;

        const finish = () => {
            if (!cancelled) {
                onComplete?.();
            }
        };

        // `animate()` on a bare value skips MotionConfig. With reduced motion
        // the stroke stands still: drawn while loading, gone on exit; enter
        // and exit hand off at once, or the phase machine would stall.
        if (reducedMotion) {
            progress.set(mode === "exit" ? 1 : 0.5);
            if (mode !== "loop") {
                finish();
            }
            return () => {
                cancelled = true;
            };
        }

        const runShrink = (from: number) => {
            const shrinkDuration = halfCycleS * ((1 - from) / 0.5);
            controls = animate(progress, 1, {
                duration: Math.max(shrinkDuration, 0.01),
                ease: [...LINE_LOADING_PULSE_EASE],
                onComplete: finish,
            });
        };

        if (mode === "loop") {
            progress.set(0);
            controls = animate(progress, 1, {
                duration: LINE_LOADING_PULSE_CYCLE_S,
                ease: [...LINE_LOADING_PULSE_EASE],
                onComplete: finish,
            });
            return () => {
                cancelled = true;
                controls?.stop();
            };
        }

        if (mode === "exit") {
            const current = progress.get();

            if (current < 0.5) {
                const growDuration = halfCycleS * ((0.5 - current) / 0.5);
                controls = animate(progress, 0.5, {
                    duration: Math.max(growDuration, 0.01),
                    ease: [...LINE_LOADING_PULSE_EASE],
                    onComplete: () => {
                        if (!cancelled) {
                            runShrink(0.5);
                        }
                    },
                });
            } else {
                runShrink(current);
            }

            return () => {
                cancelled = true;
                controls?.stop();
            };
        }

        if (mode === "enter") {
            progress.set(0);
            controls = animate(progress, 0.5, {
                duration: halfCycleS,
                ease: [...LINE_LOADING_PULSE_EASE],
                onComplete: finish,
            });
            return () => {
                cancelled = true;
                controls?.stop();
            };
        }
        return undefined;
    }, [innerWidth, loopEpoch, mode, onComplete, progress, reducedMotion]);

    return { clipWidth, clipX };
}

LineLoadingPulseStroke.displayName = "LineLoadingPulseStroke";

export default LineLoadingPulseStroke;
