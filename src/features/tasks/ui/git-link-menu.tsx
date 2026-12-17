import { MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { TaskGitLink } from "@/entities/task";

import { preloadPrDiffDialog } from "@/features/git-integration/ui";
import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";

type GitLinkMenuProperties = {
    actions: ReturnType<typeof useGitLinkActions>;
    canEdit: boolean;
    label: string;
    link: TaskGitLink;
    onCopyCheckout: () => void;
};

/** Every action of a Git link but its main one; nothing to offer, no menu. */
export function GitLinkMenu({
    actions,
    canEdit,
    label,
    link,
    onCopyCheckout,
}: GitLinkMenuProperties) {
    const { t } = useTranslation("board");
    const { branchName, pr } = link;
    const {
        canApprovePr,
        canClosePr,
        canMergePr,
        canReopenPr,
        canRequestReview,
        canViewDiff,
        handleReopenPr,
        handleUnlinkBranch,
        handleUnlinkGitLink,
        handleUnlinkPr,
        setApproveOpen,
        setCloseOpen,
        setDiffOpen,
        setMergeOpen,
        setRequestReviewOpen,
        writeActionPending,
    } = actions;
    const hasPrActions =
        canViewDiff ||
        canApprovePr ||
        canRequestReview ||
        canMergePr ||
        canClosePr ||
        canReopenPr;

    if (!branchName && !hasPrActions && !canEdit) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        aria-label={t("github.rowActions", {
                            repository: label,
                        })}
                        className="shrink-0"
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                    />
                }
            >
                <MoreHorizontal className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-52">
                {branchName ? (
                    <DropdownMenuItem onClick={onCopyCheckout}>
                        {t("github.copy")}
                    </DropdownMenuItem>
                ) : undefined}
                {canViewDiff ? (
                    <DropdownMenuItem
                        onClick={() => setDiffOpen(true)}
                        onFocus={preloadPrDiffDialog}
                        onPointerEnter={preloadPrDiffDialog}
                    >
                        {t("git.viewDiff")}
                    </DropdownMenuItem>
                ) : undefined}
                {canRequestReview ? (
                    <DropdownMenuItem
                        disabled={writeActionPending}
                        onClick={() => setRequestReviewOpen(true)}
                    >
                        {t("github.requestReview")}
                    </DropdownMenuItem>
                ) : undefined}
                {canApprovePr ? (
                    <DropdownMenuItem
                        disabled={writeActionPending}
                        onClick={() => setApproveOpen(true)}
                    >
                        {t("github.approvePr")}
                    </DropdownMenuItem>
                ) : undefined}
                {canMergePr ? (
                    <DropdownMenuItem
                        disabled={writeActionPending}
                        onClick={() => setMergeOpen(true)}
                    >
                        {t("github.mergePr")}
                    </DropdownMenuItem>
                ) : undefined}
                {canClosePr ? (
                    <DropdownMenuItem
                        disabled={writeActionPending}
                        onClick={() => setCloseOpen(true)}
                    >
                        {t("github.closePr")}
                    </DropdownMenuItem>
                ) : undefined}
                {canReopenPr ? (
                    <DropdownMenuItem
                        disabled={writeActionPending}
                        onClick={() => {
                            void handleReopenPr();
                        }}
                    >
                        {t("github.reopenPr")}
                    </DropdownMenuItem>
                ) : undefined}
                {canEdit && (branchName || hasPrActions) ? (
                    <DropdownMenuSeparator />
                ) : undefined}
                {canEdit && branchName ? (
                    <DropdownMenuItem onClick={handleUnlinkBranch}>
                        {t("github.unlinkBranch")}
                    </DropdownMenuItem>
                ) : undefined}
                {canEdit && pr ? (
                    <DropdownMenuItem onClick={handleUnlinkPr}>
                        {t("github.unlinkPr")}
                    </DropdownMenuItem>
                ) : undefined}
                {/* Both fields linked: one more item clears the whole Git link. */}
                {canEdit && branchName && pr ? (
                    <DropdownMenuItem
                        onClick={handleUnlinkGitLink}
                        variant="destructive"
                    >
                        {t("github.unlinkGitLink")}
                    </DropdownMenuItem>
                ) : undefined}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
