import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";

import { MCP_SECTION_ID } from "../lib/mcp-section-id";

/**
 * The demo home's pointer to MCP (TASK-354): one line on what an AI agent
 * does with PlotOps, and a link to the About page's MCP section, which has
 * the agent scene and how to get access.
 */
export function GuestMcpCard({ className }: { className?: string }) {
    const { t } = useTranslation("about");

    return (
        <aside
            aria-labelledby="guest-mcp-title"
            className={cn(
                "flex min-w-0 flex-col gap-3 border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
                className
            )}
        >
            <div className="flex min-w-0 items-start gap-3">
                <Bot
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <div className="flex min-w-0 flex-col gap-1">
                    <p
                        className="text-h3 text-foreground wrap-break-word"
                        id="guest-mcp-title"
                    >
                        {t("mcp.guestCard.title")}
                    </p>
                    <p className="text-ui text-muted-foreground wrap-break-word">
                        {t("mcp.guestCard.body")}
                    </p>
                </div>
            </div>
            <Link
                className="group inline-flex w-fit shrink-0 items-center gap-1.5 self-start pl-7 text-ui font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:self-center sm:pl-0"
                hash={MCP_SECTION_ID}
                to="/about"
            >
                {t("mcp.guestCard.link")}
                <ArrowRight
                    aria-hidden
                    className="size-3.5 transition-transform duration-300 [transition-timing-function:var(--ease-out-expo)] group-hover:translate-x-0.5"
                />
            </Link>
        </aside>
    );
}
