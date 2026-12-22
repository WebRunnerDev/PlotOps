import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

type BranchPatternDialogProperties = {
    allowedHeadPatterns: string[];
    /** The branch that fits none of them; the dialog is open while it is set. */
    branchName: string | undefined;
    onCancel: () => void;
    onConfirm: () => void;
};

/** Asks before linking a branch outside the Board's Allowed head patterns. */
export function BranchPatternDialog({
    allowedHeadPatterns,
    branchName,
    onCancel,
    onConfirm,
}: BranchPatternDialogProperties) {
    const { t } = useTranslation("board");
    return (
        <ConfirmDialog
            cancelLabel={t("github.patternMismatchCancel")}
            confirmLabel={t("github.patternMismatchConfirm")}
            confirmVariant="default"
            description={t("github.patternMismatchBody", {
                branch: branchName ?? "",
                patterns: allowedHeadPatterns.join(", "),
            })}
            onCancel={onCancel}
            onConfirm={onConfirm}
            open={branchName !== undefined}
            size="default"
            title={t("github.patternMismatchTitle")}
        />
    );
}
