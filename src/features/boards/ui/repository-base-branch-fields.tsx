import { useTranslation } from "react-i18next";

import type { BaseBranchDraft } from "@/features/boards/lib/base-branch-draft";
import type { BoardSettingsRepository } from "@/features/boards/model/types";

import { FieldHint } from "@/features/boards/ui/board-settings-fields";
import { cn } from "@/shared/lib/utils";
import { Input } from "@/shared/shadcn/ui/input";
import { Label } from "@/shared/shadcn/ui/label";

/**
 * Base branch inputs, one per Repository. A single Repository keeps the
 * one-field look; several get the Repository name as each field's label, in two
 * columns or, when `stacked`, one under another.
 */
export function RepositoryBaseBranchFields({
    idPrefix,
    onChange,
    repositories,
    stacked = false,
    values,
}: {
    idPrefix: string;
    onChange: (repositoryId: string, value: string) => void;
    repositories: readonly BoardSettingsRepository[];
    stacked?: boolean;
    values: BaseBranchDraft;
}) {
    const { t } = useTranslation("board");
    const hintId = `${idPrefix}-hint`;
    const single = repositories.length === 1;

    return (
        <fieldset
            aria-describedby={hintId}
            className="flex min-w-0 flex-col gap-1.5"
        >
            <legend className="mb-1.5 text-sm leading-snug font-medium">
                {t("boards.baseBranch")}
            </legend>
            <div
                className={cn(
                    "grid gap-2",
                    !single && !stacked && "sm:grid-cols-2"
                )}
            >
                {repositories.map((repository) => {
                    const id = `${idPrefix}-${repository.id}`;
                    return (
                        <div
                            className="flex min-w-0 flex-col gap-1"
                            key={repository.id}
                        >
                            {single ? undefined : (
                                <Label
                                    className="min-w-0 truncate font-mono text-xs font-normal text-muted-foreground"
                                    htmlFor={id}
                                >
                                    {repository.fullName}
                                </Label>
                            )}
                            <Input
                                aria-label={
                                    single
                                        ? t("boards.baseBranch")
                                        : t("boards.baseBranchFor", {
                                              repository: repository.fullName,
                                          })
                                }
                                className="font-mono text-sm"
                                id={id}
                                onChange={(event) =>
                                    onChange(repository.id, event.target.value)
                                }
                                placeholder={repository.defaultBranch}
                                value={values[repository.id] ?? ""}
                            />
                        </div>
                    );
                })}
            </div>
            <FieldHint id={hintId}>
                {single
                    ? t("boards.baseBranchHint")
                    : t("boards.baseBranchPerRepositoryHint")}
            </FieldHint>
        </fieldset>
    );
}
