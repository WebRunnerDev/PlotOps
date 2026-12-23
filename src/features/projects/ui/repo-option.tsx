import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { GitHubRepo } from "@/features/projects/model/types";

import { Checkbox } from "@/shared/shadcn/ui/checkbox";

type RepoOptionProperties = {
    checked: boolean;
    disabled: boolean;
    /** Name of the Team's Project already linking this repo, if any. */
    linkedProjectName: string | undefined;
    onToggle: (checked: boolean) => void;
    repo: GitHubRepo;
    /** The Repository cap is reached: unchecked repos cannot be added. */
    selectionFull: boolean;
};

/** One GitHub repository to tick in the create-Project dialog. */
export function RepoOption({
    checked,
    disabled,
    linkedProjectName,
    onToggle,
    repo,
    selectionFull,
}: RepoOptionProperties) {
    const { t } = useTranslation("home");
    const isLinked = linkedProjectName !== undefined;
    const isDisabled = disabled || isLinked || (selectionFull && !checked);
    const inputId = `create-project-repo-${repo.id}`;

    return (
        <li>
            <label
                className={
                    isDisabled
                        ? "flex cursor-not-allowed items-start gap-3 px-3 py-2.5 opacity-60"
                        : "flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted/60"
                }
                htmlFor={inputId}
            >
                <Checkbox
                    checked={checked}
                    className="mt-1"
                    disabled={isDisabled}
                    id={inputId}
                    onCheckedChange={(next) => {
                        onToggle(next === true);
                    }}
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="truncate font-medium">
                            {repo.name}
                        </span>
                        {repo.private && (
                            <Lock
                                aria-hidden
                                className="size-3 shrink-0 text-muted-foreground"
                            />
                        )}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                        {repo.full_name}
                    </p>
                    {isLinked ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {t("createProjectRepoAlreadyLinked", {
                                project: linkedProjectName,
                            })}
                        </p>
                    ) : repo.description ? (
                        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                            {repo.description}
                        </p>
                    ) : null}
                </div>
            </label>
        </li>
    );
}
