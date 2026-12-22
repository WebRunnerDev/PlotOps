import type { ReactNode } from "react";

import { LayoutGroup, motion } from "motion/react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { EASE_OUT } from "@/shared/lib/ease";
import { cn } from "@/shared/lib/utils";

import {
    type AgentSceneStep,
    sceneStepReached,
} from "../lib/agent-scene-steps";
import { useAgentSceneStep } from "../model/use-agent-scene-step";

const SCENE_TASK_KEY = "BUG-42";

const TASK_CARD_CLASS =
    "flex min-w-0 flex-col gap-1 border border-border bg-background p-2 shadow-sm";

/**
 * A looping mock of an AI agent working PlotOps over MCP (TASK-354): the ask,
 * the tool calls, and the Task appearing on a Board and changing column. It
 * is a picture, so screen readers get one label for the whole of it. Every
 * line and the card keep their room while hidden, so the scene never changes
 * height. Columns are named as the demo Board names them (`board:columns`).
 */
export function AgentScene({ className }: { className?: string }) {
    const { t } = useTranslation(["about", "board"]);
    const step = useAgentSceneStep();
    const groupId = useId();
    const reached = (target: AgentSceneStep) => sceneStepReached(step, target);
    const cardColumn = reached("move") ? "inProgress" : "todo";
    // The demo Board's own column names, so the scene and the Board agree.
    const inProgress = t("board:columns.inProgress");
    const card = (
        <>
            <span className="flex min-w-0 items-center gap-1.5 font-mono text-meta text-muted-foreground">
                <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
                {SCENE_TASK_KEY}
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
                "grid min-w-0 gap-3 border border-border bg-card/80 p-3 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] sm:gap-4 sm:p-4",
                className
            )}
            role="img"
        >
            <div aria-hidden className="flex min-w-0 flex-col gap-2">
                <p className="flex min-w-0 items-center gap-2 font-mono text-meta text-muted-foreground">
                    <span className="size-1.5 shrink-0 rounded-full bg-success cicd-status-breathe" />
                    <span className="truncate">{t("mcp.scene.chatTitle")}</span>
                </p>
                <SceneLine
                    className="self-end bg-primary/10 text-foreground"
                    shown
                >
                    {t("mcp.scene.ask")}
                </SceneLine>
                <SceneLine
                    className="font-mono text-code text-muted-foreground"
                    shown={reached("create")}
                >
                    <span className="text-primary">→ create_task</span>{" "}
                    {SCENE_TASK_KEY}
                </SceneLine>
                <SceneLine
                    className="font-mono text-code text-muted-foreground"
                    shown={reached("move")}
                >
                    <span className="text-primary">→ change_status</span>{" "}
                    {inProgress}
                </SceneLine>
                <SceneLine
                    className="bg-muted text-foreground"
                    shown={reached("reply")}
                >
                    {t("mcp.scene.reply", { key: SCENE_TASK_KEY })}
                </SceneLine>
            </div>

            <LayoutGroup id={groupId}>
                <div aria-hidden className="grid min-w-0 grid-cols-2 gap-2">
                    {(["todo", "inProgress"] as const).map((column) => (
                        <div
                            className="flex min-w-0 flex-col gap-2 border border-dashed border-border p-2"
                            key={column}
                        >
                            <p className="truncate font-mono text-meta text-muted-foreground uppercase">
                                {t(`board:columns.${column}`)}
                            </p>
                            {reached("create") && cardColumn === column ? (
                                <motion.div
                                    animate={{ opacity: 1, scale: 1 }}
                                    className={TASK_CARD_CLASS}
                                    initial={{ opacity: 0, scale: 0.92 }}
                                    layoutId="agent-scene-task"
                                    transition={{
                                        duration: 0.45,
                                        ease: EASE_OUT,
                                    }}
                                >
                                    {card}
                                </motion.div>
                            ) : (
                                // Holds the card's room, so the scene keeps
                                // its height whatever the width or language.
                                <div
                                    className={cn(TASK_CARD_CLASS, "invisible")}
                                >
                                    {card}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </LayoutGroup>
        </div>
    );
}

function SceneLine({
    children,
    className,
    shown,
}: {
    children: ReactNode;
    className?: string;
    shown: boolean;
}) {
    return (
        <p
            className={cn(
                "w-fit max-w-full min-w-0 px-2.5 py-1.5 text-ui wrap-break-word transition-[opacity,translate] duration-500 [transition-timing-function:var(--ease-out-expo)] motion-reduce:transition-none",
                shown ? "opacity-100" : "translate-y-1 opacity-0",
                className
            )}
        >
            {children}
        </p>
    );
}
