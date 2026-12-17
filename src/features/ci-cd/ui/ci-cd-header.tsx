import { GitBranch } from "lucide-react";
import { useTranslation } from "react-i18next";

type CiCdHeaderProperties = {
    /** A background refresh is running: not the first load, not a next page. */
    refreshing: boolean;
    repoLabel: string | undefined;
};

export function CiCdHeader({ refreshing, repoLabel }: CiCdHeaderProperties) {
    const { t } = useTranslation("board");

    return (
        <header className="relative flex min-w-0 flex-col gap-5 motion-reveal sm:gap-6">
            <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
                <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
                    <p className="font-mono text-meta text-primary uppercase tracking-[0.14em]">
                        {t("cicd.eyebrow")}
                    </p>
                    {refreshing ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-meta text-muted-foreground uppercase tracking-[0.12em]">
                            <span className="size-1.5 bg-primary motion-safe:animate-pulse" />
                            {t("cicd.refreshing")}
                        </span>
                    ) : undefined}
                </div>

                <h1 className="flex min-w-0 flex-wrap items-baseline gap-x-1 leading-none tracking-[-0.045em]">
                    <span className="font-heading text-[clamp(2.5rem,1rem+5vw,4.25rem)] font-bold text-foreground">
                        CI
                    </span>
                    <span className="font-heading text-[clamp(2.5rem,1rem+5vw,4.25rem)] font-bold text-muted-foreground/30">
                        /CD
                    </span>
                </h1>

                <div aria-hidden className="h-px w-14 bg-primary/70" />

                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
                    {repoLabel ? (
                        <p className="flex min-w-0 items-center gap-2 font-mono text-code text-muted-foreground">
                            <GitBranch
                                aria-hidden
                                className="size-3.5 shrink-0 text-primary/80"
                            />
                            <span className="min-w-0 truncate">
                                {repoLabel}
                            </span>
                        </p>
                    ) : (
                        <span />
                    )}
                    <p className="max-w-md text-body text-muted-foreground sm:text-right">
                        {t("cicd.description")}
                    </p>
                </div>
            </div>
        </header>
    );
}
