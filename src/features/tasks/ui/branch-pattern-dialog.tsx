import { useTranslation } from "react-i18next";

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/shared/shadcn/ui/alert-dialog";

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
        <AlertDialog
            onOpenChange={(open) => {
                if (!open) onCancel();
            }}
            open={branchName !== undefined}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {t("github.patternMismatchTitle")}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {t("github.patternMismatchBody", {
                            branch: branchName ?? "",
                            patterns: allowedHeadPatterns.join(", "),
                        })}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>
                        {t("github.patternMismatchCancel")}
                    </AlertDialogCancel>
                    <AlertDialogAction onClick={onConfirm}>
                        {t("github.patternMismatchConfirm")}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
