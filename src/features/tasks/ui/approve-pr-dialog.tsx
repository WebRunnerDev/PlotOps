import { useTranslation } from "react-i18next";

import { useGitLinkActions } from "@/features/tasks/model/use-git-link-actions";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

/** Asks before approving the PR on GitHub; stays open while that runs. */
export function ApprovePrDialog({
    actions,
    prNumber,
}: {
    actions: ReturnType<typeof useGitLinkActions>;
    prNumber: number | undefined;
}) {
    const { t } = useTranslation("board");
    const { approveOpen, approvePending, handleApprovePr, setApproveOpen } =
        actions;
    return (
        <ConfirmDialog
            cancelLabel={t("github.approvePrCancel")}
            confirmLabel={t("github.approvePrConfirm")}
            confirmVariant="default"
            description={t("github.approvePrBody")}
            onCancel={() => setApproveOpen(false)}
            onConfirm={() => {
                void handleApprovePr();
            }}
            open={approveOpen}
            pending={approvePending}
            size="default"
            title={t("github.approvePrTitle", { number: prNumber ?? 0 })}
        />
    );
}
