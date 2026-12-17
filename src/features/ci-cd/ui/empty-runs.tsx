import { cn } from "@/shared/lib/utils";

export function EmptyRuns({
    filtered,
    idleLabel,
    message,
    prompt,
    title,
    workflowsLabel,
}: {
    filtered: boolean;
    idleLabel: string;
    message: string;
    prompt: string;
    title: string;
    workflowsLabel: string;
}) {
    return (
        <div className="relative motion-reveal overflow-hidden border border-dashed border-border bg-card/30 [animation-delay:220ms]">
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-auth-atmosphere opacity-50"
            />
            <div className="relative flex items-center justify-between gap-3 border-b border-border px-3 py-2 sm:px-4">
                <span className="font-mono text-code text-primary">
                    {workflowsLabel}
                </span>
                <span
                    className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 font-mono text-meta uppercase tracking-[0.12em]",
                        filtered ? "text-amber-300" : "text-muted-foreground"
                    )}
                >
                    <span
                        className={cn(
                            "size-1.5",
                            filtered
                                ? "bg-amber-400 motion-safe:animate-pulse"
                                : "bg-muted-foreground/60"
                        )}
                    />
                    {idleLabel}
                </span>
            </div>
            <div className="relative flex flex-col gap-2 px-4 py-12 text-center sm:px-6">
                <p className="font-heading text-[clamp(1.5rem,1rem+1.5vw,2rem)] font-bold tracking-[-0.03em] text-foreground">
                    {title}
                </p>
                <p className="mx-auto max-w-md text-body text-muted-foreground">
                    {message}
                </p>
            </div>
            <div className="relative border-t border-border px-3 py-2 font-mono text-meta text-muted-foreground sm:px-4">
                <span className="text-primary/80">$</span> {prompt}
                <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 bg-primary/80 motion-safe:animate-pulse" />
            </div>
        </div>
    );
}
