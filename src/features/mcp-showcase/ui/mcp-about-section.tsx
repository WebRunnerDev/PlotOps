import { Bot, ExternalLink, KeyRound } from "lucide-react";
import { useTranslation } from "react-i18next";

import { PLOTOPS_GITHUB_URL } from "@/shared/config/open-source";
import { Button } from "@/shared/shadcn/ui/button";

import { SCENE_TASK_KEY } from "../lib/agent-scene-steps";
import { MCP_SECTION_ID } from "../lib/mcp-section-id";
import { AgentScene } from "./agent-scene";

/** What the agent can do, each with the MCP tools (or branch) that do it. */
const CAPABILITIES = [
    { key: "read", tags: ["list_tasks", "get_task"] },
    { key: "write", tags: ["create_task", "change_status"] },
    { key: "git", tags: [`fix/${SCENE_TASK_KEY}-safari-sign-in`] },
] as const;

/**
 * The About page's MCP section (TASK-354): what an AI agent does with
 * PlotOps, the agent scene, and how to get access. It is the page's loudest
 * section: a larger heading over an outlined "MCP" in the back, and the
 * scene framed as a blueprint. The server's address is not published: it
 * runs for friends, so access goes through the author.
 */
export function McpAboutSection() {
    const { t } = useTranslation("about");

    return (
        <section
            aria-labelledby="about-mcp-heading"
            className="relative isolate flex min-w-0 scroll-mt-20 flex-col gap-10 sm:gap-12"
            id={MCP_SECTION_ID}
        >
            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 -top-10 -z-10 hidden overflow-hidden sm:block"
            >
                <p className="pr-[0.06em] text-right font-heading text-[clamp(8rem,2rem+16vw,15rem)] leading-[0.78] font-bold tracking-[-0.06em] text-transparent select-none [-webkit-text-stroke:1px_color-mix(in_oklab,var(--primary)_22%,transparent)] motion-reveal [animation-delay:380ms]">
                    MCP
                </p>
            </div>

            <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-14">
                <div className="flex min-w-0 flex-col gap-4 motion-reveal [animation-delay:420ms]">
                    <p className="flex items-center gap-2 font-mono text-meta tracking-[0.14em] text-primary uppercase">
                        <Bot aria-hidden className="size-3.5 shrink-0" />
                        {t("mcp.eyebrow")}
                    </p>
                    <h2
                        className="max-w-[14ch] font-heading text-[clamp(2.25rem,1.25rem+3.4vw,3.75rem)] leading-[1.02] font-bold tracking-[-0.035em] text-balance wrap-break-word text-foreground"
                        id="about-mcp-heading"
                    >
                        {t("mcp.title")}
                    </h2>
                    <div aria-hidden className="h-px w-16 bg-primary/60" />
                </div>
                <p className="max-w-xl text-body text-muted-foreground motion-reveal [animation-delay:470ms] lg:pb-1">
                    {t("mcp.body")}
                </p>
            </div>

            <ul className="grid min-w-0 gap-6 md:grid-cols-3 md:gap-8">
                {CAPABILITIES.map(({ key, tags }, index) => (
                    <li
                        className="relative flex min-w-0 flex-col gap-2.5 border-t border-border pt-4 motion-reveal"
                        key={key}
                        style={{ animationDelay: `${500 + index * 60}ms` }}
                    >
                        <span
                            aria-hidden
                            className="absolute -top-px left-0 h-px w-10 bg-primary"
                        />
                        <span
                            aria-hidden
                            className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 font-mono text-code text-primary"
                        >
                            {tags.map((tag) => (
                                <span className="min-w-0 break-all" key={tag}>
                                    {tag}
                                </span>
                            ))}
                        </span>
                        <p className="min-w-0 text-ui text-foreground/85 wrap-break-word">
                            {t(`mcp.capabilities.${key}`)}
                        </p>
                    </li>
                ))}
            </ul>

            <AgentScene className="motion-reveal [animation-delay:600ms]" />

            <div className="grid min-w-0 gap-5 border-t border-border pt-6 motion-reveal [animation-delay:660ms] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-10">
                <div className="flex min-w-0 items-start gap-3">
                    <KeyRound
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    <p className="max-w-xl min-w-0 text-ui text-muted-foreground wrap-break-word">
                        {t("mcp.access")}
                    </p>
                </div>
                <Button
                    className="w-fit min-w-0 max-w-full shrink self-start whitespace-normal sm:self-center"
                    nativeButton={false}
                    render={
                        <a
                            href={`${PLOTOPS_GITHUB_URL}/issues/new`}
                            rel="noreferrer"
                            target="_blank"
                        />
                    }
                >
                    {t("mcp.contact")}
                    <ExternalLink data-icon="inline-end" />
                </Button>
            </div>
        </section>
    );
}
