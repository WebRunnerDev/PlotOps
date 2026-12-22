import { Bot, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

import { PLOTOPS_GITHUB_URL } from "@/shared/config/open-source";
import { Button } from "@/shared/shadcn/ui/button";

import { MCP_SECTION_ID } from "../lib/mcp-section-id";
import { AgentScene } from "./agent-scene";

const CAPABILITY_KEYS = ["read", "write", "git"] as const;

/**
 * The About page's MCP section (TASK-354): what an AI agent does with
 * PlotOps, the agent scene, and how to get access. The server's address is
 * not published: it runs for friends, so access goes through the author.
 */
export function McpAboutSection() {
    const { t } = useTranslation("about");

    return (
        <section
            aria-labelledby="about-mcp-heading"
            className="relative flex min-w-0 scroll-mt-20 flex-col gap-6 motion-reveal [animation-delay:420ms]"
            id={MCP_SECTION_ID}
        >
            <div className="flex min-w-0 flex-col gap-2">
                <p className="flex items-center gap-2 font-mono text-meta text-primary uppercase tracking-[0.14em]">
                    <Bot aria-hidden className="size-3.5 shrink-0" />
                    {t("mcp.eyebrow")}
                </p>
                <h2 className="text-h2" id="about-mcp-heading">
                    {t("mcp.title")}
                </h2>
                <div aria-hidden className="h-px w-16 bg-primary/60" />
            </div>

            <p className="max-w-xl text-body text-muted-foreground">
                {t("mcp.body")}
            </p>

            <ul className="flex min-w-0 flex-col gap-2 border-l border-primary/40 pl-4">
                {CAPABILITY_KEYS.map((key) => (
                    <li className="min-w-0 text-ui wrap-break-word" key={key}>
                        {t(`mcp.capabilities.${key}`)}
                    </li>
                ))}
            </ul>

            <AgentScene />

            <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-5">
                <p className="max-w-xl text-ui text-muted-foreground">
                    {t("mcp.access")}
                </p>
                <Button
                    className="w-fit min-w-0 max-w-full shrink self-start whitespace-normal"
                    nativeButton={false}
                    render={
                        <a
                            href={`${PLOTOPS_GITHUB_URL}/issues/new`}
                            rel="noreferrer"
                            target="_blank"
                        />
                    }
                    variant="outline"
                >
                    {t("mcp.contact")}
                    <ExternalLink data-icon="inline-end" />
                </Button>
            </div>
        </section>
    );
}
