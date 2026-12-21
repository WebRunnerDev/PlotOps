import type { RepositoryFilter } from "@/features/ci-cd/model/project-feed";
import type { BuildsRepository } from "@/features/ci-cd/model/types";

import { ALL_REPOSITORIES } from "@/features/ci-cd/model/project-feed";
import { cn } from "@/shared/lib/utils";

/** Repo filter — only rendered when the Project has several Repositories. */
export function RepositoryFilterBar({
    allLabel,
    label,
    onChange,
    repositories,
    value,
}: {
    allLabel: string;
    label: string;
    onChange: (value: RepositoryFilter) => void;
    repositories: readonly BuildsRepository[];
    value: RepositoryFilter;
}) {
    const options: [RepositoryFilter, string][] = [
        [ALL_REPOSITORIES, allLabel],
        ...repositories.map((repository): [RepositoryFilter, string] => [
            repository.id,
            repository.fullName,
        ]),
    ];
    return (
        <div
            aria-label={label}
            className="relative motion-reveal flex flex-wrap gap-1 border border-border bg-card/40 p-1 [animation-delay:160ms]"
            role="group"
        >
            {options.map(([option, optionLabel]) => {
                const active = value === option;
                return (
                    <button
                        aria-pressed={active}
                        className={cn(
                            "flex min-w-0 flex-1 items-center justify-center px-3 py-2.5 font-mono text-code transition-[color,background-color,box-shadow] duration-300 ease-(--ease-out-expo)",
                            "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            active
                                ? "bg-background text-foreground shadow-[inset_0_-2px_0_0_var(--primary)]"
                                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                        )}
                        key={option}
                        onClick={() => {
                            onChange(option);
                        }}
                        type="button"
                    >
                        <span className="min-w-0 truncate">{optionLabel}</span>
                    </button>
                );
            })}
        </div>
    );
}
