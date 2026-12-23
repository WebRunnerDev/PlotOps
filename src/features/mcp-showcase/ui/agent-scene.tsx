import type { ReactNode } from "react";

import { Bot, Check } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useInView } from "motion/react";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import { EASE_IN_OUT, EASE_OUT } from "@/shared/lib/ease";
import { cn } from "@/shared/lib/utils";

import {
    AGENT_SCENE_STEPS,
    type AgentSceneStep,
    agentSceneStepMs,
    SCENE_TASK_KEY,
    sceneStepReached,
} from "../lib/agent-scene-steps";
import { type TypingPhase, typingPhase } from "../lib/typed-text";
import { useAgentSceneStep } from "../model/use-agent-scene-step";
import { useStillScene } from "../model/use-still-scene";
import { useTypedText } from "../model/use-typed-text";

const COLUMNS = ["todo", "inProgress"] as const;

const TASK_CARD_CLASS =
    "relative flex min-w-0 flex-col gap-1.5 border border-border bg-background p-2 shadow-sm";

/** Text that keeps its room while hidden: it fades and rises into place. */
const SCENE_LINE_CLASS =
    "transition-[opacity,translate] duration-500 [transition-timing-function:var(--ease-out-expo)] motion-reduce:transition-none";

/**
 * A looping mock of an AI agent working PlotOps over MCP (TASK-354): the ask
 * types itself out, each tool call goes out and returns, and the Task appears
 * on a Board and changes column. It plays while on screen and starts over
 * when it comes back; still (reduced motion, the prerender) it shows the
 * finished story. It is a picture, so screen readers get one label for
 * the whole of it. Every line, typed text and the card keep their room while
 * hidden, so the scene never changes height. Columns are named as the demo
 * Board names them (`board:columns`).
 */
export function AgentScene({ className }: { className?: string }) {
    const { t } = useTranslation(["about", "board"]);
    const sceneReference = useRef<HTMLDivElement>(null);
    const inView = useInView(sceneReference, { amount: 0.35 });
    const still = useStillScene();
    const step = useAgentSceneStep(inView);
    const groupId = useId();
    const reached = (target: AgentSceneStep) => sceneStepReached(step, target);
    const cardColumn = reached("moved") ? "inProgress" : "todo";
    const calling = step === "createCall" || step === "moveCall";
    const askPhase = typingPhase(step, "ask", inView);
    // The demo Board's own column names, so the scene and the Board agree.
    const inProgress = t("board:columns.inProgress");
    const card = (
        <>
            <span className="flex min-w-0 items-center gap-1.5 font-mono text-meta text-muted-foreground">
                <span className="size-1.5 shrink-0 bg-destructive" />
                <span className="min-w-0 flex-1 truncate">
                    {SCENE_TASK_KEY}
                </span>
                <span className="flex size-4 shrink-0 items-center justify-center bg-primary/15 text-primary">
                    <Bot className="size-2.5" />
                </span>
            </span>
            <span className="min-w-0 text-ui text-foreground wrap-break-word">
                {t("mcp.scene.taskTitle")}
            </span>
        </>
    );

    return (
        <div
            aria-label={t("mcp.scene.label", {
                column: inProgress,
                key: SCENE_TASK_KEY,
            })}
            className={cn(
                "relative min-w-0 border border-border bg-blueprint-grid shadow-[0_24px_80px_-40px_color-mix(in_oklab,var(--primary)_30%,transparent)]",
                className
            )}
            ref={sceneReference}
            role="img"
        >
            <CornerTicks />

            <div
                aria-hidden
                className="flex min-w-0 items-center gap-3 border-b border-border bg-card/90 px-3 py-2.5 sm:px-4"
            >
                <span className="size-1.5 shrink-0 rounded-full bg-success cicd-status-breathe" />
                <span className="min-w-0 flex-1 truncate font-mono text-meta text-muted-foreground">
                    {t("mcp.scene.chatTitle")}
                </span>
                <SceneProgress playing={inView || still} step={step} />
            </div>

            <div
                aria-hidden
                className="grid min-w-0 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
            >
                <div className="relative flex min-w-0 flex-col gap-3 border-b border-border bg-card/70 p-3 sm:border-r sm:border-b-0 sm:p-5">
                    <p
                        className={cn(
                            "w-fit max-w-[92%] min-w-0 self-end border px-3 py-2 text-ui text-foreground wrap-break-word transition-colors duration-500 [transition-timing-function:var(--ease-out-expo)]",
                            // Typed in a dashed composer, filled once sent.
                            askPhase === "done"
                                ? "border-primary/25 bg-primary/10"
                                : "border-dashed border-primary/35 bg-transparent"
                        )}
                    >
                        <TypedText phase={askPhase} text={t("mcp.scene.ask")} />
                    </p>
                    <ToolCall
                        done={reached("created")}
                        ms={142}
                        name="create_task"
                        result={SCENE_TASK_KEY}
                        shown={reached("createCall")}
                    />
                    <ToolCall
                        done={reached("moved")}
                        ms={97}
                        name="change_status"
                        result={`${SCENE_TASK_KEY} → ${inProgress}`}
                        shown={reached("moveCall")}
                    />
                    <div
                        className={cn(
                            "flex min-w-0 items-start gap-2",
                            SCENE_LINE_CLASS,
                            reached("reply")
                                ? "opacity-100"
                                : "translate-y-1 opacity-0"
                        )}
                    >
                        <span className="mt-1 flex size-5 shrink-0 items-center justify-center bg-primary/15 text-primary">
                            <Bot className="size-3" />
                        </span>
                        <p className="w-fit max-w-full min-w-0 bg-muted px-3 py-2 text-ui text-foreground wrap-break-word">
                            <TypedText
                                phase={typingPhase(step, "reply", inView)}
                                text={t("mcp.scene.reply", {
                                    key: SCENE_TASK_KEY,
                                })}
                            />
                        </p>
                    </div>
                    {calling ? <SignalSweep key={step} /> : undefined}
                </div>

                <LayoutGroup id={groupId}>
                    <div className="grid min-w-0 grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-5">
                        {COLUMNS.map((column) => {
                            const holdsCard =
                                reached("created") && cardColumn === column;
                            return (
                                <div
                                    className="flex min-w-0 flex-col gap-2 border border-border bg-card/80 p-2"
                                    key={column}
                                >
                                    <p className="flex min-w-0 items-center gap-1.5 font-mono text-meta text-muted-foreground">
                                        <span className="min-w-0 flex-1 truncate">
                                            {t(`board:columns.${column}`)}
                                        </span>
                                        <ColumnCount
                                            count={holdsCard ? 2 : 1}
                                        />
                                    </p>
                                    <OtherTask />
                                    {holdsCard ? (
                                        <motion.div
                                            animate={{ opacity: 1, scale: 1 }}
                                            className={TASK_CARD_CLASS}
                                            initial={
                                                still
                                                    ? false
                                                    : { opacity: 0, scale: 0.9 }
                                            }
                                            layoutId="agent-scene-task"
                                            transition={{
                                                duration: 0.5,
                                                ease: EASE_OUT,
                                                layout: {
                                                    duration: 0.75,
                                                    ease: EASE_IN_OUT,
                                                },
                                            }}
                                        >
                                            {card}
                                            <motion.span
                                                animate={{ opacity: 0 }}
                                                className="pointer-events-none absolute -inset-px border border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_22%,transparent)]"
                                                initial={
                                                    still
                                                        ? false
                                                        : { opacity: 1 }
                                                }
                                                transition={{
                                                    delay: 0.5,
                                                    duration: 1.2,
                                                    ease: EASE_OUT,
                                                }}
                                            />
                                        </motion.div>
                                    ) : (
                                        // Holds the card's room, so the scene keeps
                                        // its height whatever the width or language.
                                        <div
                                            className={cn(
                                                TASK_CARD_CLASS,
                                                "invisible"
                                            )}
                                        >
                                            {card}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </LayoutGroup>
            </div>
        </div>
    );
}

/** A blinking caret that takes no width, so it never moves a line break. */
function Caret() {
    return (
        <span className="relative inline-block h-[1em] w-0 align-[-0.15em]">
            <motion.span
                animate={{ opacity: [1, 1, 0, 0] }}
                className="absolute inset-y-0 left-px w-0.5 bg-primary"
                transition={{
                    duration: 1,
                    ease: EASE_IN_OUT,
                    repeat: Infinity,
                    times: [0, 0.5, 0.5, 1],
                }}
            />
        </span>
    );
}

/** A column's Task count; a new number slides in when it changes. */
function ColumnCount({ count }: { count: number }) {
    return (
        <span className="relative shrink-0 overflow-hidden border border-border px-1 text-foreground tabular-nums">
            <AnimatePresence initial={false}>
                <motion.span
                    animate={{ opacity: 1, y: 0 }}
                    className="block"
                    initial={{ opacity: 0, y: "60%" }}
                    key={count}
                    transition={{ duration: 0.4, ease: EASE_OUT }}
                >
                    {count}
                </motion.span>
            </AnimatePresence>
        </span>
    );
}

/** Registration marks on the scene's corners, as on a blueprint. */
function CornerTicks() {
    return (
        <span aria-hidden className="pointer-events-none absolute -inset-px">
            <span className="absolute top-0 left-0 size-3 border-t border-l border-primary" />
            <span className="absolute top-0 right-0 size-3 border-t border-r border-primary" />
            <span className="absolute bottom-0 left-0 size-3 border-b border-l border-primary" />
            <span className="absolute right-0 bottom-0 size-3 border-r border-b border-primary" />
        </span>
    );
}

/** Another Task already on the Board, drawn as a sketch. */
function OtherTask() {
    return (
        <span className="flex min-w-0 flex-col gap-1.5 border border-border/70 bg-background/40 p-2">
            <span className="h-1.5 w-8 bg-muted-foreground/25" />
            <span className="h-2 w-4/5 bg-muted-foreground/15" />
            <span className="h-2 w-1/2 bg-muted-foreground/15" />
        </span>
    );
}

/** Three dots that pulse while a tool call waits for its result. */
function PendingDots() {
    return (
        <span className="flex items-center gap-1 self-center">
            {[0, 1, 2].map((dot) => (
                <motion.span
                    animate={{ opacity: [0.25, 1, 0.25] }}
                    className="size-1 bg-primary"
                    key={dot}
                    transition={{
                        delay: dot * 0.14,
                        duration: 0.8,
                        ease: EASE_IN_OUT,
                        repeat: Infinity,
                    }}
                />
            ))}
        </span>
    );
}

/**
 * One segment per step, as long as the step lasts: the loop's own clock.
 * A paused scene shows the segments it has not played yet as empty.
 */
function SceneProgress({
    playing,
    step,
}: {
    playing: boolean;
    step: AgentSceneStep;
}) {
    return (
        <span className="flex w-20 shrink-0 gap-1 sm:w-36">
            {AGENT_SCENE_STEPS.map((segment) => {
                const current = segment === step;
                const filled =
                    (!current && sceneStepReached(step, segment)) ||
                    (current && playing);
                return (
                    <span
                        className="h-0.5 min-w-0 overflow-hidden bg-border"
                        key={segment}
                        style={{ flexGrow: agentSceneStepMs(segment) }}
                    >
                        <motion.span
                            animate={{ scaleX: filled ? 1 : 0 }}
                            className="block h-full origin-left bg-primary"
                            initial={false}
                            transition={
                                current && filled
                                    ? {
                                          duration:
                                              agentSceneStepMs(segment) / 1000,
                                          ease: "linear",
                                      }
                                    : { duration: 0 }
                            }
                        />
                    </span>
                );
            })}
        </span>
    );
}

/**
 * A light that runs down the seam between the chat and the Board (across
 * it, on a phone) while a tool call travels to PlotOps.
 */
function SignalSweep() {
    return (
        <>
            <span className="pointer-events-none absolute inset-y-0 -right-px hidden w-px overflow-hidden sm:block">
                <motion.span
                    animate={{ y: "300%" }}
                    className="block h-1/3 w-px bg-linear-to-b from-transparent via-primary to-transparent"
                    initial={{ y: "-100%" }}
                    transition={{ duration: 0.7, ease: EASE_IN_OUT }}
                />
            </span>
            <span className="pointer-events-none absolute inset-x-0 -bottom-px h-px overflow-hidden sm:hidden">
                <motion.span
                    animate={{ x: "300%" }}
                    className="block h-px w-1/3 bg-linear-to-r from-transparent via-primary to-transparent"
                    initial={{ x: "-100%" }}
                    transition={{ duration: 0.7, ease: EASE_IN_OUT }}
                />
            </span>
        </>
    );
}

/** An MCP tool call: it goes out pending, then returns its result. */
function ToolCall({
    done,
    ms,
    name,
    result,
    shown,
}: {
    done: boolean;
    ms: number;
    name: string;
    result: ReactNode;
    shown: boolean;
}) {
    return (
        <div
            className={cn(
                "flex min-w-0 flex-col gap-1 border-l-2 bg-background/70 py-1.5 pr-2.5 pl-3 font-mono text-code",
                SCENE_LINE_CLASS,
                done ? "border-primary" : "border-primary/40",
                shown ? "opacity-100" : "translate-y-1 opacity-0"
            )}
        >
            <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-primary">
                    {name}
                </span>
                <span className="grid shrink-0 justify-items-end *:col-start-1 *:row-start-1">
                    <span
                        className={cn(
                            "flex items-center gap-1 text-meta text-success normal-case tabular-nums transition-opacity duration-300",
                            done ? "opacity-100" : "opacity-0"
                        )}
                    >
                        <Check className="size-3" />
                        {ms}ms
                    </span>
                    {shown && !done ? <PendingDots /> : undefined}
                </span>
            </span>
            <span
                className={cn(
                    "min-w-0 text-muted-foreground wrap-break-word",
                    SCENE_LINE_CLASS,
                    done ? "opacity-100" : "opacity-0"
                )}
            >
                ↳ {result}
            </span>
        </div>
    );
}

/** A chat line typing itself out over the room its whole text takes. */
function TypedText({ phase, text }: { phase: TypingPhase; text: string }) {
    const typed = useTypedText(text, phase);
    const typing = typed.length < text.length;

    return (
        <span className="grid min-w-0 *:col-start-1 *:row-start-1">
            <span className="invisible">{text}</span>
            <span>
                {typed}
                {typing ? <Caret /> : undefined}
            </span>
        </span>
    );
}
