import { Check, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Task } from "@/entities/task";
import type { GitLinkRepository } from "@/features/tasks/lib/task-git-links";
import type { AttachKind } from "@/features/tasks/model/use-git-attach";

import { generateBranchName } from "@/features/tasks/lib/format-branch";
import { useGitAttach } from "@/features/tasks/model/use-git-attach";
import { Button } from "@/shared/shadcn/ui/button";
import { Input } from "@/shared/shadcn/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";
import { Spinner } from "@/shared/shadcn/ui/spinner";

type GitAttachFormProperties = {
    attach: AttachKind;
    attachment: ReturnType<typeof useGitAttach>;
    repositories: GitLinkRepository[];
    task: Task;
};

/** The form "+ Link" opens; Enter confirms, Escape closes only the form. */
export function GitAttachForm({
    attach,
    attachment,
    repositories,
    task,
}: GitAttachFormProperties) {
    const { t } = useTranslation("board");
    const {
        attachLoading,
        attachRepository,
        chooseRepository,
        closeAttach,
        draft,
        handleAttachConfirm,
        setDraft,
    } = attachment;
    const attachHint =
        attach === "branch"
            ? t("github.linkBranchHint")
            : attach === "pr"
              ? t("github.linkPrHint")
              : t("github.linkCommitHint");
    const attachPlaceholder =
        attach === "branch"
            ? t("github.linkBranchPlaceholder")
            : attach === "pr"
              ? t("github.linkPrPlaceholder")
              : t("github.linkCommitPlaceholder");
    const attachConfirmLabel =
        attach === "branch"
            ? t("github.linkConfirm")
            : attach === "pr"
              ? t("github.linkPrConfirm")
              : t("github.linkCommitConfirm");

    return (
        <div
            className="flex min-w-0 flex-col gap-2"
            data-testid="github-attach-form"
        >
            <p className="text-ui text-muted-foreground">{attachHint}</p>
            {attach !== "commit" && repositories.length > 1 ? (
                <Select
                    onValueChange={(value) => {
                        if (typeof value !== "string") return;
                        chooseRepository(value);
                    }}
                    value={attachRepository?.id}
                >
                    <SelectTrigger
                        aria-label={t("github.repository")}
                        className="w-full font-mono text-code"
                    >
                        <span className="truncate">
                            {attachRepository?.fullName}
                        </span>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {repositories.map((repository) => (
                            <SelectItem
                                key={repository.id}
                                value={repository.id}
                            >
                                {repository.fullName}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            ) : undefined}
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                    aria-label={attachPlaceholder}
                    autoFocus
                    className="min-w-0 font-mono text-code"
                    disabled={attachLoading}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            handleAttachConfirm();
                        }
                        if (event.key === "Escape" && !attachLoading) {
                            event.stopPropagation();
                            closeAttach();
                        }
                    }}
                    placeholder={attachPlaceholder}
                    value={draft}
                />
                <div className="flex shrink-0 items-center gap-2">
                    {attach === "branch" ? (
                        <Button
                            aria-label={t("github.generateBranch")}
                            onClick={() =>
                                setDraft(
                                    generateBranchName(
                                        task.key,
                                        task.title,
                                        task.type
                                    )
                                )
                            }
                            size="icon-sm"
                            title={t("github.generateBranch")}
                            type="button"
                            variant="ghost"
                        >
                            <Sparkles aria-hidden />
                        </Button>
                    ) : undefined}
                    <Button
                        aria-label={attachConfirmLabel}
                        disabled={attachLoading}
                        onClick={handleAttachConfirm}
                        size="icon-sm"
                        type="button"
                        variant="outline"
                    >
                        {attachLoading ? <Spinner /> : <Check />}
                    </Button>
                    <Button
                        aria-label={t("github.linkCancel")}
                        disabled={attachLoading}
                        onClick={closeAttach}
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                    >
                        <X />
                    </Button>
                </div>
            </div>
        </div>
    );
}
