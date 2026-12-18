import type { CSSProperties } from "react";

import { useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";

import { clearSsgAuthSessionMask } from "@/shared/lib/ssg-auth-session-mask";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";

const BRAND = "PlotOps";

type BootScreenProperties = {
    className?: string;
    /** Error state — message + retry instead of loading status. */
    error?: {
        message: string;
        onRetry: () => void;
        retryLabel: string;
    };
    /** Leaving: plays the exit; the caller unmounts it after `BOOT_EXIT_MS`. */
    exiting?: boolean;
};

/**
 * Full-viewport auth boot — brand-first signature while the session restores
 * (or boot fails). Opacity + translate only: clip-path / filter on a
 * full-viewport layer janks. CSS keyframes, not motion, so the boot screen
 * does not bring motion into the entry (TASK-220); reduced motion skips the
 * entrance (index.css).
 */
export function BootScreen({
    className,
    error,
    exiting,
}: BootScreenProperties) {
    const { t } = useTranslation("auth");

    // Hand viewport from the static SSG mask to BootScreen in the same frame.
    useLayoutEffect(() => {
        clearSsgAuthSessionMask();
    }, []);

    const statusLabel = error ? null : t("boot.loading");

    return (
        <div
            aria-busy={!error}
            aria-live="polite"
            className={cn(
                // Flat boot surface — grid atmosphere is paint-heavy under motion.
                "relative flex min-h-dvh w-full min-w-0 flex-col items-center justify-center overflow-hidden bg-background px-6 py-16",
                exiting ? "boot-exit" : "boot-rise",
                className
            )}
            role="status"
            style={{
                ...enter({ delayMs: 0, durationMs: 320, fromY: "4%" }),
                transform: "translateZ(0)",
            }}
        >
            <span className="sr-only">
                {error ? error.message : t("boot.loadingAria")}
            </span>

            <CropMarks />

            <div className="relative z-10 flex w-full max-w-lg flex-col items-start gap-6 sm:max-w-xl sm:gap-7 md:translate-x-[-4%]">
                <p
                    className="boot-rise font-mono text-meta text-primary uppercase tracking-[0.16em]"
                    style={enter({
                        delayMs: 40,
                        durationMs: 450,
                        fromY: "10px",
                    })}
                >
                    {t("boot.eyebrow")}
                </p>

                <BrandMark />

                <div
                    className="boot-rise flex w-full flex-col gap-4"
                    style={enter({
                        delayMs: 360,
                        durationMs: 450,
                        fromY: "12px",
                    })}
                >
                    {error ? (
                        <div className="flex max-w-sm flex-col items-start gap-4">
                            <p className="text-ui text-muted-foreground">
                                {error.message}
                            </p>
                            <Button onClick={error.onRetry} type="button">
                                {error.retryLabel}
                            </Button>
                        </div>
                    ) : (
                        <p className="font-mono text-meta text-muted-foreground normal-case tracking-[0.08em]">
                            {statusLabel}
                            <span
                                aria-hidden
                                className="ml-0.5 inline-block text-primary motion-safe:animate-pulse"
                            >
                                _
                            </span>
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}

function BrandMark() {
    return (
        <div className="relative">
            {/* Soft glow via gradient only — CSS filter blur is a paint trap on boot. */}
            <div
                aria-hidden
                className="boot-fade pointer-events-none absolute top-1/2 left-1/2 size-[min(22rem,70vw)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--primary)_35%,transparent)_0%,transparent_70%)] opacity-70 motion-reduce:opacity-55"
                style={enter({ delayMs: 200, durationMs: 700 })}
            />

            <p
                aria-hidden
                className="relative font-heading text-[clamp(3.25rem,2rem+8vw,7rem)] font-bold leading-[0.9] tracking-tighter text-foreground"
            >
                {[...BRAND].map((char, index) => (
                    // Mask clips the rise vertically only: tracking-tighter
                    // makes each box narrower than its glyph, so clipping
                    // x too shaves the right edge off letters (the final s).
                    <span
                        className="inline-block overflow-y-clip pb-[0.06em] align-bottom"
                        // biome-ignore lint/suspicious/noArrayIndexKey: stable brand string
                        key={`${char}-${index}`}
                    >
                        <span
                            className="boot-rise inline-block will-change-transform"
                            style={enter({
                                delayMs: 80 + index * 40,
                                durationMs: 700,
                                fromOpacity: 1,
                                fromY: "110%",
                            })}
                        >
                            {char}
                        </span>
                    </span>
                ))}
            </p>
        </div>
    );
}

function CropMarks() {
    const arm = "absolute bg-primary/40";
    const length_ = "h-3 w-px sm:h-4";
    const wid = "h-px w-3 sm:w-4";

    return (
        <div
            aria-hidden
            className="boot-fade pointer-events-none absolute inset-5 sm:inset-8"
            style={enter({ delayMs: 120, durationMs: 500 })}
        >
            <span className={cn(arm, length_, "top-0 left-0")} />
            <span className={cn(arm, wid, "top-0 left-0")} />
            <span className={cn(arm, length_, "top-0 right-0")} />
            <span className={cn(arm, wid, "top-0 right-0")} />
            <span className={cn(arm, length_, "bottom-0 left-0")} />
            <span className={cn(arm, wid, "bottom-0 left-0")} />
            <span className={cn(arm, length_, "bottom-0 right-0")} />
            <span className={cn(arm, wid, "bottom-0 right-0")} />
        </div>
    );
}

/**
 * One step of the entrance, read by the `boot-rise` / `boot-fade` keyframes in
 * index.css: start offset (`y`), start opacity, delay and duration.
 */
function enter({
    delayMs,
    durationMs,
    fromOpacity = 0,
    fromY = "0",
}: {
    delayMs: number;
    durationMs: number;
    fromOpacity?: number;
    fromY?: string;
}): CSSProperties {
    return {
        "--boot-delay": `${delayMs}ms`,
        "--boot-duration": `${durationMs}ms`,
        "--boot-from-opacity": fromOpacity,
        "--boot-from-y": fromY,
    } as CSSProperties;
}
