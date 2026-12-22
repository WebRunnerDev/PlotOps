import { useTranslation } from "react-i18next";

import type { GitMergeMethod } from "@/features/git-integration";

import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from "@/shared/shadcn/ui/select";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

const MERGE_METHODS: GitMergeMethod[] = ["squash", "merge", "rebase"];

/** Asks for the merge method, then merges on GitHub; open while that runs. */
export function MergePrDialog({
    actions,
    baseBranch,
    prNumber,
}: {
    actions: ReturnType<typeof useGitLinkActions>;
    baseBranch: null | string;
    prNumber: number | undefined;
}) {
    const { t } = useTranslation("board");
    const {
        handleMergeConfirm,
        mergeMethod,
        mergeOpen,
        mergePending,
        setMergeMethod,
        setMergeOpen,
    } = actions;

    const mergeMethodLabel = (method: GitMergeMethod) => {
        switch (method) {
            case "merge": {
                return t("github.mergeMethodMerge");
            }
            case "rebase": {
                return t("github.mergeMethodRebase");
            }
            case "squash": {
                return t("github.mergeMethodSquash");
            }
        }
    };

    return (
        <ConfirmDialog
            cancelLabel={t("github.mergePrCancel")}
            confirmLabel={t("github.mergePrConfirm")}
            confirmVariant="default"
            description={t("github.mergePrBody", { base: baseBranch ?? "—" })}
            onCancel={() => setMergeOpen(false)}
            onConfirm={() => {
                void handleMergeConfirm();
            }}
            open={mergeOpen}
            pending={mergePending}
            size="default"
            title={t("github.mergePrTitle", { number: prNumber ?? 0 })}
        >
            <div className="flex flex-col gap-2 px-4 sm:px-6">
                <p className="text-meta text-muted-foreground">
                    {t("github.mergeMethod")}
                </p>
                <Select
                    onValueChange={(value) => {
                        if (
                            value === "squash" ||
                            value === "merge" ||
                            value === "rebase"
                        ) {
                            setMergeMethod(value);
                        }
                    }}
                    value={mergeMethod}
                >
                    {/* RU labels carry GitHub's term in parentheses
                                and need up to two lines in the 320 px dialog */}
                    <SelectTrigger
                        aria-label={t("github.mergeMethod")}
                        className="min-h-8 w-full font-mono text-code whitespace-normal data-[size=default]:h-auto"
                    >
                        <span className="min-w-0 flex-1 text-left">
                            {mergeMethodLabel(mergeMethod)}
                        </span>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {MERGE_METHODS.map((method) => (
                            <SelectItem key={method} value={method}>
                                <span className="whitespace-normal">
                                    {mergeMethodLabel(method)}
                                </span>
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
        </ConfirmDialog>
    );
}
